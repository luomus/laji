import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnChanges
} from '@angular/core';
import { components } from 'projects/laji-api-client/generated/api';
import { highlightName, TextSegment } from './highlight-name';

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

  nameType?: TaxonAutocompleteResponse['nameType'];
  scientificName?: string;
  vernacularName?: string;
  matchingName?: string;
  scientificNameSegments: TextSegment[] = [];
  vernacularNameSegments: TextSegment[] = [];
  matchingNameSegments: TextSegment[] = [];
  informalTaxonGroups?: {
    id: string;
    name: string;
  }[] = [];
  informalTaxonGroupClasses: string[] = [];
  taxonRank?: string;
  isFinnish?: boolean;
  isGbif?: boolean;

  ngOnChanges(): void {
    if (this.taxon) {
      this.nameType = this.taxon.nameType;

      this.scientificName = this.taxon.scientificName;
      this.vernacularName = this.taxon.vernacularName;
      this.matchingName = this.taxon.matchingName;

      this.scientificNameSegments = highlightName(this.scientificName, this.search, true);
      this.vernacularNameSegments = highlightName(this.vernacularName, this.search);
      this.matchingNameSegments = highlightName(this.matchingName, this.search);

      this.informalTaxonGroups = this.taxon['informalGroups'] || [];
      this.informalTaxonGroupClasses = this.informalTaxonGroups.map(group => group.id);
      this.taxonRank = this.taxon.taxonRank;
      this.isFinnish = this.taxon['finnish'];
      this.isGbif = this.taxon['checklist'] === 'MR.2';
    }
  }
}
