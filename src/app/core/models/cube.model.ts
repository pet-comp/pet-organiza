// Os ids de raridade vêm do Firebase (cubes/catalogo/rarity): comum, raro, epico, lendario, dev...
export type CubeRarity = string;

// cubes/catalogo/cube_catalog/{cuboId}
export interface CubeCatalogItem {
  id: string;
  nome: string;
  descricao: string;
  raridade: CubeRarity;
  categoria: string;
  imagemUrl: string;
  skillIds: string[];
  precisaRedesign?: boolean;
  criadoPor?: string;
}

// cubes/catalogo/rarity/{raridadeId}
export interface CubeRarityInfo {
  id: CubeRarity;
  nome: string;
  peso_common: number;  // chance no sorteio normal
  peso_premium: number; // chance no sorteio premium
  sorteavel: boolean;
}

// users/{uid}/cubos/{cuboId}
export interface UserCube {
  cuboId: string;
  quantidade: number;
  xpAtual: number;
  nivel: number;
  obtidoEm: string; // ISO
  ultimoResgateEm?: number | null; // ms; atualizado a cada resgate de cubo grátis
}

// Retorno de salvarAberturaCaixa
export interface CubeOpenResponse {
  saldo: number; // saldo de arestas depois da compra
  resultados: CubeOpenResult[];
}

// Um item por cubo sorteado (na ordem do sorteio)
export interface CubeOpenResult {
  cuboId: string;
  repetido: boolean;
  subiuNivel: boolean;
  estado: UserCube;
}

// cubes/catalogo (campos do documento)
export interface CubeConfig {
  atualizadoEm: string;
  roletaAtiva: boolean; // false = trava a loja inteira (roleta e resgates)
}

// cubes/catalogo/collections/{categoriaId}  (o id é o valor do campo `categoria` dos cubos)
// tipo: 'normal'  = sai na roleta e aparece sempre
//       'evento'  = só na roleta (e na lista) entre inicio e fim
//       'oculto'  = nunca na roleta; só aparece depois que o jogador tem um cubo dela
export interface CubeCollectionInfo {
  id: string;
  nome: string;
  ordem: number;
  tipo: string;           // 'normal' | 'evento' | 'oculto' (ausente = normal)
  inicio?: number | null; // ms, só pra tipo 'evento'
  fim?: number | null;    // ms, só pra tipo 'evento'
  ativo?: boolean;        // false = desliga o evento manualmente
}

// cubes/catalogo/store/{itemId} com tipo 'cubo_gratis'
export interface CubeFreeItem {
  id: string;
  cuboId: string;
  inicio: number | null; // ms
  fim: number | null;    // ms
  ativo: boolean;        // false = fecha o item manualmente
}

// cubes/catalogo/store/{itemId}
export interface CubeStoreItem {
  id: string;
  tipo: string;        // 'caixa'
  nome: string;
  descricao: string;
  preco: number;
  quantidade: number;  // cubos sorteados por compra
  premium: boolean;    // true = usa peso_premium
  img: string;
  ordem: number;
}

// O que as telas consomem (catálogo + estado do usuário).
// Mantém os nomes antigos (name, img, description) pra não quebrar cube-card e os HTMLs.
export interface Cube {
  id: string;
  name: string;
  rarity: CubeRarity;
  rarityName: string;
  category: string;
  img: string;
  locked: boolean;
  xp: number;
  level: number;
  description: string;
  dateAcquired?: string;
  buff?: string;
}

// Imagem usada quando o cubo não tem imagemUrl ou o arquivo não existe no app
export const CUBE_IMG_FALLBACK = 'assets/cubes/Cube_NotFound.svg';

// Último recurso: se até o Cube_NotFound.svg faltar, usa este SVG embutido no código
const CUBE_IMG_INLINE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
      '<polygon points="100,30 170,70 100,110 30,70" fill="#d9d9e3"/>' +
      '<polygon points="30,70 100,110 100,185 30,145" fill="#b8b8c8"/>' +
      '<polygon points="170,70 100,110 100,185 170,145" fill="#9c9cb0"/>' +
      '<text x="100" y="100" font-family="Arial, sans-serif" font-size="56" font-weight="bold" ' +
      'fill="#ffffff" text-anchor="middle">?</text></svg>',
  );

// Usar em todo <img> de cubo: (error)="onImgError($event)"
// Ordem: imagem original -> Cube_NotFound.svg -> SVG embutido
export function usarImagemPadrao(event: Event): void {
  const img = event.target as HTMLImageElement;
  if (img.src.startsWith('data:')) return; // já está no último recurso
  img.src = img.src.includes(CUBE_IMG_FALLBACK) ? CUBE_IMG_INLINE : CUBE_IMG_FALLBACK;
}