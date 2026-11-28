import { Directive, ElementRef, OnDestroy, OnInit } from '@angular/core';

// Move o elemento para o <body> enquanto ele existir.
//
// Por que: o cabeçalho (e a barra de abas) do app ficam FORA da página. Um overlay desenhado
// dentro da página nunca passa por cima deles, não importa o z-index. Montado direto no <body>,
// o overlay cobre a tela inteira, inclusive a barra superior.
//
// Uso: <div class="meu-overlay" *ngIf="aberto" appBodyPortal> ... </div>
@Directive({
  selector: '[appBodyPortal]',
  standalone: true,
})
export class BodyPortalDirective implements OnInit, OnDestroy {
  constructor(private el: ElementRef<HTMLElement>) {}

  ngOnInit() {
    document.body.appendChild(this.el.nativeElement);
  }

  ngOnDestroy() {
    this.el.nativeElement.remove();
  }
}