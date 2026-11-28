import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { movimentoReduzido, vibrar } from 'src/app/core/utils/confetti';

// Palco da abertura da caixa: tela escura, holofote de cima pra baixo, caixa no centro
// esperando os toques. Cada um dos 3 toques pisca a caixa em branco e vibra; no terceiro
// ela treme e estoura num clarão. O evento (aberta) avisa a página, que então mostra o cubo.
@Component({
  selector: 'app-cube-box-stage',
  templateUrl: './cube-box-stage.component.html',
  styleUrls: ['./cube-box-stage.component.scss'],
  standalone: true,
  imports: [CommonModule],
})
export class CubeBoxStageComponent implements OnDestroy {
  @Input() imagem: string = '';
  @Input() nome: string = '';

  @Output() aberta = new EventEmitter<void>();

  readonly toquesNecessarios = 3;
  toques = 0;
  piscada = 0; // conta os piscões; par/ímpar alterna a animação pra ela reiniciar a cada toque

  fase: 'espera' | 'tremendo' | 'estourou' = 'espera';

  private timers: ReturnType<typeof setTimeout>[] = [];

  get dica(): string {
    const faltam = this.toquesNecessarios - this.toques;
    if (faltam <= 0) return '';
    if (faltam === this.toquesNecessarios) return 'Toque na caixa para abrir!';
    return faltam === 1 ? 'Mais 1 toque!' : `Mais ${faltam} toques!`;
  }

  tocar() {
    if (this.fase !== 'espera') return;

    this.toques++;
    this.piscada++;

    // toques 1 e 2: pisca e vibra (o segundo mais forte)
    if (this.toques < this.toquesNecessarios) {
      vibrar(this.toques === 1 ? 30 : 55);
      return;
    }

    // terceiro toque: a caixa treme e estoura
    vibrar(80);
    this.fase = 'tremendo';
    const tempoTremer = movimentoReduzido() ? 0 : 450;
    this.agendar(() => this.estourar(), tempoTremer);
  }

  private estourar() {
    this.fase = 'estourou';
    vibrar([40, 30, 90]);

    // dá tempo do clarão aparecer; depois a página mostra o cubo
    this.agendar(() => this.aberta.emit(), movimentoReduzido() ? 150 : 450);
  }

  onImgError(event: Event) {
    // a imagem da caixa vem do Firebase; se faltar, só esconde em vez de mostrar o ícone quebrado
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }

  private agendar(acao: () => void, ms: number) {
    this.timers.push(setTimeout(acao, ms));
  }

  ngOnDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }
}