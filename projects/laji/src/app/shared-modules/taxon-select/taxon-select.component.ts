import { ChangeDetectionStrategy, ChangeDetectorRef, Component,
EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { Observable, of as ObservableOf } from 'rxjs';
import { distinctUntilChanged, map, switchMap, take } from 'rxjs';
import { TaxonAutocompleteService } from '../../shared/service/taxon-autocomplete.service';
import { LajiApiClientService } from 'projects/laji-api-client/src/laji-api-client.service';


@Component({
    selector: 'laji-taxon-select',
    template: `<input
    #typeahead
    [ngClass]="{loading: typeaheadLoading}"
    type="text"
    [class]="class"
    [name]="name"
    [placeholder]="placeholder"
    [(ngModel)]="_taxonName"
    [luTypeahead]="dataSource"
    [luTypeaheadOptionsLimit]="typeaheadLimit"
    [luTypeaheadWaitMs]="200"
    [luTypeaheadMinLength]="3"
    [luTypeaheadSelectFirstItem]="!allowInvalid"
    [luTypeaheadOptionField]="'autocompleteSelectedName'"
    (luTypeaheadLoading)="changeTypeaheadLoading($event)"
    (luTypeaheadOnSelect)="onTaxonSelect($event)"
    [luTypeaheadItemTemplate]="taxonItem"
    (keyup)="onTaxonSelect($event)"
    autocomplete="off"
    autocorrect="off">

    <ng-template #taxonItem let-model="item">
     <span class="autocomplete-container">
      <laji-autocomplete-display-name [taxon]="model" [search]="_taxonName ? _taxonName : ''"></laji-autocomplete-display-name>
     </span>
    </ng-template>
  `,
    styleUrls: ['taxon-select.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class TaxonSelectComponent {
  @Input() searchParams = {};
  @Input() name = 'target';
  @Input() placeholder = '';
  @Input() typeaheadItemTemplate: any;
  @Input() allowInvalid = true;
  @Input() convertIdToName = true;
  @Input() container?: string;
  @Input() class = 'form-control input-sm taxonomy-search';
  @Output() taxonIdChange = new EventEmitter<string>();

  @ViewChild('typeahead', { static: true }) typeahead!: any;

  private typeaheadMatch?: {id: string; match: string};
  private enteredValue?: string;

  public _taxonName?: string;
  public typeaheadLimit = 10;
  public typeaheadLoading = false;
  public dataSource: Observable<any>;
  currentLang?: string;

  constructor(
    private api: LajiApiClientService,
    private cdr: ChangeDetectorRef,
    private taxonAutocompleteService: TaxonAutocompleteService
  ) {
    this.dataSource = Observable.create((observer: any) => {
      observer.next(this._taxonName);
    })
      .pipe(
        distinctUntilChanged(),
        switchMap((token: string) => this.getTaxa(token)),
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        map((taxa: any[]) => taxa.map(taxon => ({
          ...taxon,
          autocompleteSelectedName: this.taxonAutocompleteService.getAutocompleteSelectedName(taxon)
        }))),
        switchMap((data: any[]) => {
          this.typeaheadMatch = undefined;
          if (this._taxonName) {
            const searchTerm = this._taxonName.toLowerCase();
            if (data.length > 0 && (data[0].value.toLowerCase() === searchTerm || data[0].key.toLowerCase() === searchTerm)) {
              this.typeaheadMatch = {id: data[0].key, match: this._taxonName};
              if (this.enteredValue === this._taxonName) {
                this.selectValue(this.typeaheadMatch.id, true);
                return ObservableOf([]);
              }
            }
            return ObservableOf(data);
          }
          return ObservableOf([]);
        })
      );
  }

  @Input() set taxonId(id: string|undefined) {
    if (!id) {
      this._taxonName = id;
    }
    if (this._taxonName || !this.convertIdToName) {
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    this.getTaxa(id!).pipe(
      take(1)
    ).subscribe(result => {
      this._taxonName = result[0] && result[0].value || id;
      this.cdr.markForCheck();
    });
  }

  changeTypeaheadLoading(e: boolean): void {
    this.typeaheadLoading = e;
  }

  onTaxonSelect(event: any) {
    if (event.item?.autocompleteSelectedName) {
      this._taxonName = event.item.autocompleteSelectedName;
    }
    this.enteredValue = undefined;
    if (this._taxonName === '') {
      this.selectValue(undefined, false);
    } else if (event.item?.key) {
      this.typeaheadMatch = {id: event.item.key, match: event.item.value};
      this.selectValue(event.item.key, true);
    } else if (event.key === 'Enter') {
      if (this.typeaheadMatch && this.typeaheadMatch.match === this._taxonName) {
        this.selectValue(this.typeaheadMatch.id, true);
      } else {
        this.enteredValue = this._taxonName;
      }
    }
  }

  private selectValue(key?: string, blur?: boolean) {
    this.taxonIdChange.emit(key);
    this._taxonName = (this.container === 'laji-taxonomy') ? '' : this._taxonName;
    if (blur) {
      this.blur();
    }
  }

  private blur() {
    this.typeahead.nativeElement.blur();
  }

  public getTaxa(query: string) {
    return this.api.get('/autocomplete/taxa', { query: {
      query,
      limit: this.typeaheadLimit,
      checklist: 'MR.1,MR.2',
      ...this.searchParams
    } }, { langFallback: false }).pipe(map(({results}) => results));
  }
}
