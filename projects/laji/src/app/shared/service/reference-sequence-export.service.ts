import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { components } from 'projects/laji-api-client/generated/api.d';
import { FORMAT } from '../../shared-modules/download-modal/download.component';
import { ExportService } from './export.service';
import { MetadataService } from './metadata.service';
import { dictionarifyByKey } from '../utils';
import { map, switchMap } from 'rxjs';

type Taxon = components['schemas']['LajiBackendTaxon'];
type ReferenceSequence = NonNullable<Taxon['referenceSequences']>[number];

interface ReferenceSequenceColumn {
  prop: keyof ReferenceSequence;
  label: string;
}

@Injectable({
  providedIn: 'root'
})
export class ReferenceSequenceExportService {

  private columns: ReferenceSequenceColumn[] = [
    { prop: 'sequenceText', label: 'taxonomy.referenceSequences.sequenceText' },
    { prop: 'locus', label: 'taxonomy.referenceSequences.locus' },
    { prop: 'specimenId', label: 'taxonomy.referenceSequences.specimenId' },
    { prop: 'externalSequenceId', label: 'taxonomy.referenceSequences.externalSequenceId' }
  ];

  constructor(
    private translate: TranslateService,
    private exportService: ExportService,
    private metadataService: MetadataService
  ) {}

  download(
    taxa: Pick<Taxon, 'id' | 'referenceSequences'>[],
    fileType: Exclude<FORMAT, 'gpkg'>,
    filename: string,
    options: { includeTaxonId?: boolean; includeSequenceId?: boolean } = {}
  ) {
    const columns = [...this.columns];

    if (options.includeSequenceId) {
      columns.push({
        prop: 'id',
        label: 'taxonomy.referenceSequences.sequenceID'
      });
    }

    return this.metadataService.getRange('MX.sequenceLocusEnum').pipe(
      map(locusEnums => {
        const locusById = dictionarifyByKey(locusEnums, 'id');

        const headers = [
          ...(options.includeTaxonId
            ? [this.translate.instant('taxonomy.referenceSequences.taxonId')]
            : []),
          ...columns.map(col => this.translate.instant(col.label))
        ];

        const rows = taxa.flatMap(taxon =>
          (taxon.referenceSequences ?? []).map(refSeq => [
            ...(options.includeTaxonId ? [taxon.id] : []),
            ...columns.map(col => {
              if (col.prop === 'locus') {
                return locusById[refSeq.locus]?.label ?? refSeq.locus;
              }

              return refSeq[col.prop];
            })
          ])
        );

        return [headers, ...rows];
      }),
      switchMap(aoa => this.exportService.export(
        aoa,
        fileType,
        filename,
        { forceQuotes: true }
      ))
    );
  }
}
