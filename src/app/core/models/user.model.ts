export interface UserProfile {
  id: string;
  name: string;
  username: string;
  email: string;
  birthDate?: string;
  totalCubos: number;
  arestas: number;
  cuboEquipado: string;
  dailyReward?: boolean;
  lastDailyRewardDate?: string;
}

export interface AppSettings {
  darkMode: boolean;
  notifications: boolean;
  habitReminders: boolean;
  soundEffects: boolean;
  language: string;
}