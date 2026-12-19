import { Injectable } from '@angular/core';
import { from, Observable } from 'rxjs';
import { map, concatMap, toArray } from 'rxjs';
import { TriplestoreLabelService } from './triplestore-label.service';
import { buildAutocompleteDisplay, renderAutocompleteDisplayHtml } from '../autocomplete-display/autocomplete-display';
import type { components } from 'projects/laji-api-client/generated/api';

type TaxonAutocompleteResponse = components['schemas']['TaxonAutocompleteResponse'];

export interface TaxaWithAutocomplete extends TaxonAutocompleteResponse {
  autocompleteDisplayName: string;
  autocompleteSelectedName: string;
}

@Injectable({
  providedIn: 'root'
})

export class TaxonAutocompleteService {
  constructor(
    private tripleStoreService: TriplestoreLabelService
  ) { }

  getInfo(taxa: TaxonAutocompleteResponse[], text: string): Observable<TaxaWithAutocomplete[]> {
    return from(taxa).pipe(
      concatMap(taxon => this.tripleStoreService.get(taxon['taxonRank']).pipe(
        map(rank => ({
          ...taxon,
          autocompleteDisplayName: this.getAutocompleteDisplayName(taxon, rank, text),
          autocompleteSelectedName: this.getAutocompleteSelectedName(taxon)
        }))
      )),
      toArray()
    );
  }


  getAutocompleteDisplayName(taxon: TaxonAutocompleteResponse, rank: string, text: string): string {
    return renderAutocompleteDisplayHtml(buildAutocompleteDisplay(taxon, text), rank);
  }

  getAutocompleteSelectedName(taxon: any): string {
    switch (taxon['nameType']) {
      case 'MX.scientificName':
        return taxon['scientificName'];
      case 'MX.hasSynonym':
        return taxon['scientificName'];
      case 'MX.birdlifeCode':
      case 'MX.euringCode':
        return taxon['matchingName'].toLowerCase();
      case 'MX.vernacularName':
      case 'MX.alternativeVernacularName':
      case 'MX.obsoleteVernacularName':
      case 'MX.tradeName':
      case 'MX.colloquialVernacularName':
        return taxon['vernacularName']
          ? taxon['vernacularName']
          : taxon['scientificName']
            ? taxon['scientificName']
            : taxon['id'];
      default:
        return taxon['scientificName'];
    }
  }
}
