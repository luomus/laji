import { Component, NgZone, OnInit, ChangeDetectorRef, Renderer2 } from '@angular/core';

@Component({
  selector: `laji-navbar-container`,
  templateUrl: `./navbar.container.html`,
  standalone: false
})
export class NavbarContainerComponent implements OnInit {
  mobile = false;

  constructor(
    private zone: NgZone,
    private cd: ChangeDetectorRef,
    private renderer: Renderer2,
  ) { }

  ngOnInit() {
    this.updateMobileMode();
    this.zone.runOutsideAngular(() => {
      this.renderer.listen(window, 'resize', () => {
        this.updateMobileMode();
      });
    });
  }

  updateMobileMode() {
    const _mobile = this.mobile;
    if (window.innerWidth < 768) {
      this.mobile = true;
    } else {
      this.mobile = false;
    }
    if (_mobile !== this.mobile) {
      this.cd.detectChanges();
    }
  }
}
