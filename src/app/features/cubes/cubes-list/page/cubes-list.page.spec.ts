import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CubesListPage } from './cubes-list.page';
import { FirebaseService } from 'src/app/services/firebase.service';

describe('CubesListPage', () => {
  let component: CubesListPage;
  let fixture: ComponentFixture<CubesListPage>;
  let firebaseMock: jasmine.SpyObj<FirebaseService>;

  const caixa: any = {
    id: 'caixa-basica',
    nome: 'Caixa Básica',
    img: 'caixa.png',
    descricao: '',
    preco: 50,
    quantidade: 1,
    premium: false,
  };

  const cuboBase = (id: string, rarity: string): any => ({
    id,
    name: id,
    rarity,
    rarityName: rarity,
    category: 'basico',
    img: '',
    locked: true,
    xp: 0,
    level: 1,
    description: '',
  });

  beforeEach(async () => {
    firebaseMock = jasmine.createSpyObj('FirebaseService', [
      'aguardarUsuario',
      'salvarAberturaCaixa',
      'resgatarCuboGratis',
      'buscarArestas',
    ]);

    await TestBed.configureTestingModule({
      imports: [CubesListPage],
      providers: [provideRouter([]), { provide: FirebaseService, useValue: firebaseMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(CubesListPage);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // estado mínimo, sem passar pelo carregamento do Firebase
    (component as any).uid = 'u1';
    component.carregando = false;
    component.arestasSaldo = 100;
    component.config = { atualizadoEm: '', roletaAtiva: true };
    component.raridades = [
      { id: 'comum', nome: 'Comum', peso_common: 90, peso_premium: 70, sorteavel: true } as any,
      { id: 'lendario', nome: 'Lendário', peso_common: 10, peso_premium: 30, sorteavel: true } as any,
    ];
    component.colecoes = [];
    component.cubes = [cuboBase('c1', 'comum'), cuboBase('l1', 'lendario')];
  });

  afterEach(() => fixture.destroy());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('clicar em comprar só abre a confirmação, sem cobrar nada', () => {
    component.pedirConfirmacao(caixa);

    expect(component.caixaParaConfirmar).toBe(caixa);
    expect(firebaseMock.salvarAberturaCaixa).not.toHaveBeenCalled();
    expect(component.arestasSaldo).toBe(100);
  });

  it('cancelar fecha a confirmação sem comprar', () => {
    component.pedirConfirmacao(caixa);
    component.cancelarCompra();

    expect(component.caixaParaConfirmar).toBeNull();
    expect(firebaseMock.salvarAberturaCaixa).not.toHaveBeenCalled();
  });

  it('confirmar efetua a compra e abre o palco', async () => {
    firebaseMock.salvarAberturaCaixa.and.resolveTo({
      saldo: 50,
      resultados: [
        {
          cuboId: 'c1',
          repetido: false,
          subiuNivel: false,
          estado: { xpAtual: 0, nivel: 1, obtidoEm: new Date().toISOString() },
        },
      ],
    } as any);

    component.pedirConfirmacao(caixa);
    await component.confirmarCompra();

    expect(firebaseMock.salvarAberturaCaixa).toHaveBeenCalled();
    expect(component.caixaParaConfirmar).toBeNull();
    expect(component.palcoAberto).toBeTrue();
  });

  it('saldo insuficiente é sinalizado na confirmação', () => {
    component.arestasSaldo = 10;
    component.pedirConfirmacao(caixa);

    expect(component.saldoInsuficiente).toBeTrue();
    expect(component.saldoDepoisDaCompra).toBe(0);
  });

  it('abre o palco ao comprar e só mostra o cubo depois que a caixa estoura', async () => {
    firebaseMock.salvarAberturaCaixa.and.resolveTo({
      saldo: 50,
      resultados: [
        {
          cuboId: 'l1',
          repetido: false,
          subiuNivel: false,
          estado: { xpAtual: 0, nivel: 1, obtidoEm: new Date().toISOString() },
        },
      ],
    } as any);

    await component.abrirCaixa(caixa);

    expect(component.arestasSaldo).toBe(50);
    expect(component.palcoAberto).toBeTrue();
    expect(component.aguardandoPalco).toBeTrue();
    expect(component.palcoImagem).toBe('caixa.png');
    // fila segurada: o cubo ainda não aparece
    expect(component.showUnlockCard).toBeFalse();
    expect(component.displayQueue.length).toBe(1);

    component.aoAbrirCaixa();

    expect(component.aguardandoPalco).toBeFalse();
    expect(component.showUnlockCard).toBeTrue();
    expect(component.unlockedCube?.id).toBe('l1');
    expect(component.palcoSaindo).toBeTrue(); // palco esmaece por baixo do cubo
  });

  it('toque na tela durante a revelação pula direto pro card', () => {
    component.showUnlockAnimationForCube({ ...component.cubes[0], locked: false });
    component.fasePremio = 'cubo';

    component.pularParaCard();

    expect(component.fasePremio).toBe('card');
  });

  it('não abre o palco quando o saldo é insuficiente', async () => {
    component.arestasSaldo = 10;

    await component.abrirCaixa(caixa);

    expect(component.palcoAberto).toBeFalse();
    expect(component.erro).toBe('Arestas insuficientes.');
    expect(firebaseMock.salvarAberturaCaixa).not.toHaveBeenCalled();
  });

  it('não abre o palco se a compra falhar no servidor', async () => {
    firebaseMock.salvarAberturaCaixa.and.rejectWith({ code: 'caixa-invalida' });

    await component.abrirCaixa(caixa);

    expect(component.palcoAberto).toBeFalse();
    expect(component.erro).toBe('Essa caixa não está mais disponível.');
  });

  it('cubo grátis aparece direto, sem palco', () => {
    component.showUnlockAnimationForCube({ ...component.cubes[0], locked: false });

    expect(component.palcoAberto).toBeFalse();
    expect(component.showUnlockCard).toBeTrue();
  });
});