import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnChanges
} from '@angular/core';
import { components } from 'projects/laji-api-client/generated/api';
import {
  AutocompleteDisplay,
  buildAutocompleteDisplay,
  displayPartRoleClasses
} from '../../autocomplete-display/autocomplete-display';

type TaxonAutocompleteResponse = components['schemas']['TaxonAutocompleteResponse'];

@Component({
  selector: 'laji-autocomplete-display-name',
  templateUrl: './autocomplete-display-name.component.html',
  styleUrls: ['./autocomplete-display-name.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class AutocompleteDisplayNameComponent implements OnChanges {
  @Input() taxon?: TaxonAutocompleteResponse;
  @Input() search = '';

  display?: AutocompleteDisplay;
  readonly roleClasses = displayPartRoleClasses;

  ngOnChanges(): void {
    this.display = this.taxon ? buildAutocompleteDisplay(this.taxon, this.search) : undefined;
  }
}
