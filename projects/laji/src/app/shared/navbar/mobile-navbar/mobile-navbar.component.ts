import { Component, DOCUMENT, HostListener, Inject, OnDestroy, OnInit, Renderer2, ChangeDetectorRef, AfterViewInit } from '@angular/core';
import { NavigationSkipped, NavigationStart, Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { UserService } from '../../service/user.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'laji-mobile-navbar',
  templateUrl: './mobile-navbar.component.html',
  styleUrls: ['./mobile-navbar.component.scss'],
  standalone: false
})
export class MobileNavbarComponent implements OnInit, AfterViewInit, OnDestroy {
  collapse = false;
  devRibbon = false;
  readonly languageNavigationInfo = {};
  private unsubscribe$ = new Subject<void>();
  private originalBodyOverflow = '';

  constructor(
    private router: Router,
    public translate: TranslateService,
    public userService: UserService,
    @Inject(DOCUMENT) private document: Document,
    private renderer: Renderer2,
    private cdr: ChangeDetectorRef
  ) {
    this.devRibbon = environment.displayDevRibbon || environment.production === false;
  }

  ngOnInit() {
    this.router.events.pipe(takeUntil(this.unsubscribe$)).subscribe((event) => {
      if (
        (event instanceof NavigationStart || event instanceof NavigationSkipped)
        && this.router.currentNavigation()?.extras.info !== this.languageNavigationInfo
      ) {
        this.closeMenu();
      }
    });
  }

  ngAfterViewInit() {
    this.cdr.detectChanges();
  }

  ngOnDestroy() {
    this.closeMenu();
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  onCollapse() {
    if (this.collapse) {
      this.closeMenu();
    } else {
      this.originalBodyOverflow = this.document.body.style.overflow;
      this.renderer.setStyle(this.document.body, 'overflow', 'hidden');
      this.collapse = true;
    }
  }

  @HostListener('document:keydown.escape')
  closeMenu() {
    if (!this.collapse) {
      return;
    }
    this.collapse = false;
    if (this.originalBodyOverflow) {
      this.renderer.setStyle(this.document.body, 'overflow', this.originalBodyOverflow);
    } else {
      this.renderer.removeStyle(this.document.body, 'overflow');
    }
  }

  doLogin(event: Event) {
    event.preventDefault();
    this.closeMenu();
    this.userService.redirectToLogin();
  }
}
