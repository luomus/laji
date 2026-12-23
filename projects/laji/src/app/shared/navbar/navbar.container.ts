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
    const mobile = window.innerWidth < 768;
    if (this.mobile !== mobile) {
      this.zone.run(() => {
        this.mobile = mobile;
        this.cd.detectChanges();
      });
    }
  }
}
