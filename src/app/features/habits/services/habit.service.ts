import { inject, Injectable } from '@angular/core';
import { Habit, HabitView } from '../../../core/models/habit.model';
import { FirebaseService } from 'src/app/services/firebase.service';
import { AuthService } from 'src/app/core/services/auth.service';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import {
  getLocalTodayString,
  normalizeDateString,
} from 'src/app/core/utils/date.utils';

@Injectable({
  providedIn: 'root',
})
export class HabitService {
  constructor() {}

  router = inject(Router);
  firebaseService = inject(FirebaseService);
  authService = inject(AuthService);
  alertController = inject(AlertController);

  async showAlert(titulo: string, mensagem: string) {
    const alert = await this.alertController.create({
      header: titulo,
      message: mensagem,
      buttons: ['OK'],
    });
    await alert.present();
  }

  // Lista com hábitos do banco
  private habits: Habit[] = [];

  async carregarDados(): Promise<void> {
    const uid = await this.authService.waitForUid();
    if (!uid) {
      await this.showAlert('Erro', 'Sessão expirada. Faça login novamente.');
      await this.router.navigate(['/auth/login']);
      return;
    }

    const loaded = await this.firebaseService.buscarHabitos(uid);
    this.habits = loaded.map((h) => ({
      ...h,
      checkIns: Array.isArray(h.checkIns) ? h.checkIns : [],
    }));
  }

  // Função utilitária para normalizar datas no fuso local ('YYYY-MM-DD')
  dateToString(date: Date): string {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Verifica se a data informada corresponde ao dia de hoje (fuso local)
  isTodayDate(date: Date): boolean {
    return this.dateToString(date) === getLocalTodayString();
  }

  // Converte 'YYYY-MM-DD' para Date no fuso local (00:00:00)
  private parseLocalDate(dateStr: string): Date {
    const normalized = normalizeDateString(dateStr) || getLocalTodayString();
    const [year, month, day] = normalized.split('-').map(Number);
    if (!year || !month || !day) {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    return new Date(year, month - 1, day);
  }

  // Verifica se o hábito está disponível em uma determinada data
  isHabitAvailableOnDate(habit: Habit, date: Date): boolean {
    if (habit.customDays && habit.customDays.length > 0) {
      return habit.customDays.includes(date.getDay());
    }
    return true;
  }

  // Calcula o total de dias disponíveis para concluir um hábito do tipo 'data'
  private calculateTargetDays(habit: Habit): number {
    if (!habit.completionTarget) return 1;
    const startDate = this.parseLocalDate(
      habit.createdAt || getLocalTodayString(),
    );
    const endDate = this.parseLocalDate(String(habit.completionTarget));

    if (endDate.getTime() <= startDate.getTime()) {
      return 1;
    }

    let availableDays = 0;
    const cursor = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );

    while (cursor.getTime() <= endDate.getTime()) {
      if (this.isHabitAvailableOnDate(habit, cursor)) {
        availableDays++;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return Math.max(1, availableDays);
  }

  // Calcula o progresso e conclusão do hábito (por número de check-ins ou por dias)
  private calculateCompletionStats(
    habit: Habit,
    isDoneOnSelectedDate: boolean,
  ): {
    totalDone: number;
    target: number;
    progressPercentage: number;
    daysLeft: string | number;
    isInfinity: boolean;
    concluido: boolean;
  } {
    const uniqueCheckIns = Array.from(
      new Set(
        (habit.checkIns || [])
          .map((d) => normalizeDateString(d))
          .filter((d): d is string => Boolean(d)),
      ),
    );
    const totalDone = uniqueCheckIns.length;

    if (habit.completionType === 'data' && habit.completionTarget) {
      const targetDays = this.calculateTargetDays(habit);
      const progressPercentage = Math.min(
        100,
        Math.round((totalDone / targetDays) * 100),
      );
      const remainingDays = Math.max(0, targetDays - totalDone);
      return {
        totalDone,
        target: targetDays,
        progressPercentage,
        daysLeft: `${remainingDays} dias`,
        isInfinity: false,
        concluido: totalDone >= targetDays,
      };
    }

    const targetNumber = Number(habit.completionTarget);
    if (habit.completionType === 'numero' && targetNumber > 0) {
      const progressPercentage = Math.min(
        100,
        Math.round((totalDone / targetNumber) * 100),
      );
      return {
        totalDone,
        target: targetNumber,
        progressPercentage,
        daysLeft: `${totalDone}/${targetNumber}`,
        isInfinity: false,
        concluido: totalDone >= targetNumber,
      };
    }

    return {
      totalDone,
      target: 1,
      progressPercentage: isDoneOnSelectedDate ? 100 : 0,
      daysLeft: 'infinite',
      isInfinity: true,
      concluido: false,
    };
  }

  // Gera a visualização dos hábitos para uma data ESPECÍFICA do calendário
  getHabitsForDate(selectedDate: Date): HabitView[] {
    const selectedDateStr = this.dateToString(selectedDate);

    return this.habits
      .filter((habit) => this.isHabitAvailableOnDate(habit, selectedDate))
      .map((habit) => {
        const checkIns = Array.isArray(habit.checkIns) ? habit.checkIns : [];
        const isDone = checkIns.includes(selectedDateStr);

        const { currentStreak, maxStreak } = this.calculateStreaks(
          habit,
          selectedDate,
        );

        const { progressPercentage, daysLeft, isInfinity } =
          this.calculateCompletionStats(habit, isDone);

        return {
          ...habit,
          reminder:
            habit.frequency.charAt(0).toUpperCase() + habit.frequency.slice(1),
          daysLeft,
          record: maxStreak,
          currentStreak,
          progressPercentage,
          isInfinity,
          isDoneOnSelectedDate: isDone,
        };
      });
  }

  // Adiciona um novo hábito
  async addHabit(habitData: Habit) {
    const uid = await this.authService.waitForUid();
    if (!uid) {
      await this.showAlert('Erro', 'Sessão expirada. Faça login novamente.');
      await this.router.navigate(['/auth/login']);
      return;
    }

    const docId = await this.firebaseService.criarHabito(uid, {
      title: habitData.title,
      color: habitData.color,
      lightColor: habitData.lightColor,
      type: habitData.type,
      frequency: habitData.frequency,
      customDays: habitData.customDays ?? [],
      completionType: habitData.completionType,
      completionTarget: habitData.completionTarget,
      notificationEnabled: habitData.notificationEnabled,
      notificationTime: habitData.notificationTime,
      createdAt: habitData.createdAt,
      checkIns: habitData.checkIns ?? [],
    });

    this.habits.unshift({
      ...habitData,
      id: docId,
      checkIns: habitData.checkIns ?? [],
    });
  }

  // Atualiza um hábito existente no banco de dados
  async updateHabit(habitData: Habit): Promise<void> {
    const uid = await this.authService.waitForUid();
    if (!uid) {
      await this.showAlert('Erro', 'Sessão expirada. Faça login novamente.');
      await this.router.navigate(['/auth/login']);
      return;
    }

    const { currentStreak, maxStreak } = this.calculateStreaks(
      habitData,
      new Date(),
    );
    const isDoneToday = (habitData.checkIns || []).includes(
      getLocalTodayString(),
    );
    const { progressPercentage, concluido } = this.calculateCompletionStats(
      habitData,
      isDoneToday,
    );

    await this.firebaseService.atualizarHabito(uid, habitData.id, {
      title: habitData.title,
      color: habitData.color,
      lightColor: habitData.lightColor,
      type: habitData.type,
      frequency: habitData.frequency,
      customDays: habitData.customDays ?? [],
      completionType: habitData.completionType,
      completionTarget: habitData.completionTarget,
      notificationEnabled: habitData.notificationEnabled,
      notificationTime: habitData.notificationTime ?? '07:00',
      currentStreak,
      record: maxStreak,
      progressPercentage,
      concluido,
    });
  }

  // Faz ou desfaz o check-in apenas se a data selecionada for o dia de hoje
  async toggleCheckIn(habitId: string, date: Date): Promise<void> {
    const habit = this.habits.find((h) => h.id === habitId);
    if (!habit) return;

    const dateStr = this.dateToString(date);
    const todayStr = getLocalTodayString();

    if (dateStr !== todayStr) {
      await this.showAlert(
        'Atenção',
        'Você só pode fazer check-in nos hábitos do dia de hoje.',
      );
      return;
    }

    if (!this.isHabitAvailableOnDate(habit, date)) {
      await this.showAlert(
        'Atenção',
        'Este hábito não está disponível no dia de hoje.',
      );
      return;
    }

    const uid = await this.authService.waitForUid();
    if (!uid) {
      await this.showAlert('Erro', 'Sessão expirada. Faça login novamente.');
      await this.router.navigate(['/auth/login']);
      return;
    }

    if (!Array.isArray(habit.checkIns)) {
      habit.checkIns = [];
    }

    const previousCheckIns = [...habit.checkIns];
    const index = habit.checkIns.indexOf(dateStr);

    try {
      if (index > -1) {
        // Desfazer check-in de hoje
        habit.checkIns.splice(index, 1);

        const { currentStreak, maxStreak } = this.calculateStreaks(habit, date);
        const { progressPercentage, concluido } = this.calculateCompletionStats(
          habit,
          false,
        );

        await this.firebaseService.desfazerCheckInHabito(uid, habit.id, {
          dataCheckIn: dateStr,
          checkIns: [...habit.checkIns],
          streak: currentStreak,
          record: maxStreak,
          progressPercentage,
          concluido,
        });
      } else {
        // Fazer check-in de hoje
        habit.checkIns.push(dateStr);

        const { currentStreak, maxStreak } = this.calculateStreaks(habit, date);
        const { progressPercentage, concluido } = this.calculateCompletionStats(
          habit,
          true,
        );

        const resultado = await this.firebaseService.checkInHabito(
          uid,
          habit.id,
          {
            dataCheckIn: dateStr,
            checkIns: [...habit.checkIns],
            streak: currentStreak,
            record: maxStreak,
            progressPercentage,
            concluido,
          },
        );

        if (resultado.arestasRecebidas > 0) {
          const arestasAtuais = this.authService.currentUser()?.arestas ?? 0;
          this.authService.atualizarDadosLocais({
            arestas: arestasAtuais + resultado.arestasRecebidas,
          });
        }
      }
    } catch (error) {
      habit.checkIns = previousCheckIns;
      await this.showAlert(
        'Erro',
        'Não foi possível salvar o check-in no banco de dados.',
      );
    }
  }

  // Verifica se houve algum dia disponível em que o hábito deixou de ser concluído
  // no intervalo estrito (startDate, endDate)
  private hasMissedAvailableDayBetween(
    habit: Habit,
    startDate: Date,
    endDate: Date,
  ): boolean {
    const cursor = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + 1,
    );
    const end = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate(),
    );

    while (cursor.getTime() < end.getTime()) {
      if (this.isHabitAvailableOnDate(habit, cursor)) {
        return true;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return false;
  }

  // Calcula o streak considerando apenas os dias em que o hábito esteve disponível
  private calculateStreaks(
    habit: Habit,
    targetDate: Date,
  ): { currentStreak: number; maxStreak: number } {
    let currentStreak = 0;
    let maxStreak = 0;
    let tempStreak = 0;

    // Normaliza, remove duplicatas e ordena as datas mais antigas para as mais novas
    const sortedCheckIns = Array.from(
      new Set(
        (habit.checkIns || [])
          .map((d) => normalizeDateString(d))
          .filter((d): d is string => Boolean(d)),
      ),
    ).sort();

    if (sortedCheckIns.length === 0) {
      return { currentStreak: 0, maxStreak: 0 };
    }

    const targetNormalized = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
    );

    let previousDate: Date | null = null;
    let lastCheckInUpToTarget: Date | null = null;
    let streakAtLastCheckIn = 0;

    for (const dateStr of sortedCheckIns) {
      const d = this.parseLocalDate(dateStr);

      if (!previousDate) {
        tempStreak = 1;
      } else {
        const missedAvailableDay = this.hasMissedAvailableDayBetween(
          habit,
          previousDate,
          d,
        );
        if (!missedAvailableDay) {
          tempStreak++; // Dias disponíveis consecutivos concluídos
        } else {
          tempStreak = 1; // Pulou pelo menos um dia disponível, reseta a contagem
        }
      }

      if (tempStreak > maxStreak) {
        maxStreak = tempStreak;
      }
      previousDate = d;

      if (d.getTime() <= targetNormalized.getTime()) {
        lastCheckInUpToTarget = d;
        streakAtLastCheckIn = tempStreak;
      }
    }

    if (!lastCheckInUpToTarget) {
      currentStreak = 0;
    } else if (lastCheckInUpToTarget.getTime() === targetNormalized.getTime()) {
      currentStreak = streakAtLastCheckIn;
    } else {
      const missedBetweenLastAndTarget = this.hasMissedAvailableDayBetween(
        habit,
        lastCheckInUpToTarget,
        targetNormalized,
      );
      const todayNormalized = this.parseLocalDate(getLocalTodayString());
      const isPastTargetUnchecked =
        targetNormalized.getTime() < todayNormalized.getTime() &&
        this.isHabitAvailableOnDate(habit, targetNormalized);

      if (missedBetweenLastAndTarget || isPastTargetUnchecked) {
        currentStreak = 0;
      } else {
        currentStreak = streakAtLastCheckIn;
      }
    }

    return { currentStreak, maxStreak };
  }

  // Busca uma única instância para a tela de edição
  getHabitById(id: string): Habit | undefined {
    return this.habits.find((h) => h.id === id);
  }

  // Remove o hábito permanentemente da lista mestre e do banco de dados
  async deleteHabit(id: string): Promise<void> {
    const uid = await this.authService.waitForUid();
    if (!uid) {
      await this.showAlert('Erro', 'Sessão expirada. Faça login novamente.');
      await this.router.navigate(['/auth/login']);
      return;
    }

    await this.firebaseService.deletarHabito(uid, id);

    const index = this.habits.findIndex((h) => h.id === id);
    if (index > -1) {
      this.habits.splice(index, 1);
    }
  }
}
