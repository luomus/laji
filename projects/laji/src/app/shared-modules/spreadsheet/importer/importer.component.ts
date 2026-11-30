/* eslint-disable @typescript-eslint/no-non-null-assertion */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  TemplateRef,
  ViewChild
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { forkJoin, from as ObservableFrom, Observable, of, Subscription } from 'rxjs';
import { FormService } from '../../../shared/service/form.service';
import { IFormField, VALUE_IGNORE } from '../model/excel';
import { CombineToDocument, IDocumentData, ImportService } from '../service/import.service';
import { MappingService } from '../service/mapping.service';
import { SpreadsheetService } from '../service/spreadsheet.service';
import { GeoConvertService } from '../../../shared/service/geo-convert.service';
import { ToastsService } from '../../../shared/service/toasts.service';
import { AugmentService } from '../service/augment.service';
import { DialogService } from '../../../shared/service/dialog.service';
import { LocalStorage } from 'ngx-webstorage';
import Hash from 'object-hash';
import { ImportTableColumn } from '../../../haseka/tools/model/import-table-column';
import { catchError, concatMap, filter, map, switchMap, takeUntil, tap, toArray } from 'rxjs';
import { ExcelToolService } from '../service/excel-tool.service';
import { LatestDocumentsFacade } from '../../latest-documents/latest-documents.facade';
import { ISpreadsheetState, SpreadsheetFacade, Step } from '../spreadsheet.facade';
import { FileService, instanceOfFileLoad, IFileLoad } from '../service/file.service';
import { IUserMappingFile, MappingFileService } from '../service/mapping-file.service';
import { Logger } from '../../../shared/logger';
import { toHtmlSelectElement } from '../../../shared/service/html-element.service';
import { ModalRef, ModalService } from 'projects/laji-ui/src/lib/modal/modal.service';

import type { components } from 'projects/laji-api-client/generated/api';
import type { paths } from 'projects/laji-api-client/generated/api';

type Form = components['schemas']['Form'];
type PublicityRestrictions = NonNullable<paths['/documents/batch/{jobID}']['post']['parameters']['query']>['publicityRestrictions'];
type BatchJob = components['schemas']['BatchJobValidationStatusResponse'];
type FileLoad = IFileLoad & { isGIS?: boolean };

const GIS_COORDINATE_FIELD = 'footprintWKT';
const COORDINATE_FIELD = 'gatherings[*].geometry';
const NAMEDPLACE_FIELD = 'gatherings[*].namedPlaceID';
const EXTERNAL_LABEL = [
  'editors[*]',
  'gatheringEvent.leg[*]'
];

@Component({
    selector: 'laji-importer',
    templateUrl: './importer.component.html',
    styleUrls: ['./importer.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class ImporterComponent implements OnInit, OnDestroy {

  @ViewChild('rowNumber', { static: true }) rowNumberTpl!: TemplateRef<any>;
  @ViewChild('statusCol', { static: true }) statusColTpl!: TemplateRef<any>;
  @ViewChild('valueCol', { static: true }) valueColTpl!: TemplateRef<any>;
  @ViewChild('mapModal', { static: true }) mapModal!: TemplateRef<any>;

  @LocalStorage() uploadedFiles?: any;
  @LocalStorage() partiallyUploadedFiles?: any;
  @LocalStorage('importCombineBy', CombineToDocument.gathering) combineBy?: CombineToDocument;
  @LocalStorage('importIncludeOnlyWithCount', false) onlyWithCount?: boolean;
  _onlyWithCount?: boolean;

  @Input() allowedCombineOptions: CombineToDocument[] = [CombineToDocument.all, CombineToDocument.gathering];

  _forms: Observable<string[]> = this.formService.getGloballyAllowedSpreadsheetForms().pipe(
    map(_forms => _forms.map(form => form.id))
  );

  @Input()
  set forms(forms: string[]) {
    this._forms = of(forms);
  }

  isGisImport?: boolean;
  data?: {[key: string]: any}[];
  mappedData?: {[key: string]: any}[];
  parsedData?: IDocumentData[];
  header?: {[key: string]: string};
  fields?: {[key: string]: IFormField};
  dataColumns?: ImportTableColumn[];
  job?: BatchJob;
  docCnt = 0;
  origColMap?: {[key: string]: string};
  colMap?: {[key: string]: string};
  valueMap: {[key: string]: {[value: string]: any}} = {};
  formID?: string;
  form!: Form;
  bstr?: string;
  mimeType?: string;
  errors: any;
  valid = false;
  priv: PublicityRestrictions = 'MZ.publicityRestrictionsPrivate';
  publ: PublicityRestrictions = 'MZ.publicityRestrictionsPublic';
  excludedFromCopy: string[] = [];
  userMappings: any;
  separator = MappingService.valueSplitter;
  hash?: string;
  currentTitle?: string;
  fileLoading = false;
  total = 0;
  current = 0;
  step = Step;
  currentUserMappingHash?: string;
  toHtmlSelectElement = toHtmlSelectElement;

  combineOptions: CombineToDocument[] = [
    CombineToDocument.gathering,
    CombineToDocument.all,
    CombineToDocument.none
  ];

  vm$: Observable<ISpreadsheetState>;

  private fileLoaderSub?: Subscription;

  showOnlyErroneous = false;
  sheetLoadErrorMsg = '';

  private modal?: ModalRef;

  constructor(
    private formService: FormService,
    private spreadSheetService: SpreadsheetService,
    private geoConvertService: GeoConvertService,
    private translateService: TranslateService,
    private cdr: ChangeDetectorRef,
    private importService: ImportService,
    private mappingService: MappingService,
    private mappingFileService: MappingFileService,
    private toastsService: ToastsService,
    private augmentService: AugmentService,
    private dialogService: DialogService,
    private excelToolService: ExcelToolService,
    private latestFacade: LatestDocumentsFacade,
    private spreadsheetFacade: SpreadsheetFacade,
    private fileService: FileService,
    private logger: Logger,
    private modalService: ModalService,
    private translate: TranslateService
  ) {
    this.vm$ = spreadsheetFacade.vm$;
  }

  ngOnInit() {
    this.spreadsheetFacade.clear();
  }

  ngOnDestroy() {
    this.spreadsheetFacade.goToStep(Step.empty);

    if (this.fileLoaderSub) {
      this.fileLoaderSub.unsubscribe();
    }
  }

  /*
  Check that required columns have a non-empty cell at each row.

  Example data:
  [
    { "B": "data2", "C": "data3", "D": "data4" },
    { "A": "data1", "B": "data2", "C": "data3", "D": "data4" }
  ]
  Example columnMap:
    { "A": "gatheringEvent.leg[*]", "B": "gatheringEvent.dateBegin",
      "C": "gatherings[*].geometry", "D": "gatherings[*].units[*].identifications[*].taxon" }
 */
  checkEarlyValidation = (data: {[key: string]: string}[], columnMap: {[key: string]: string}) => (
    data.every(row => {
      const entries = Object.entries(row);
      const isDelete = entries.some(([k,v]) =>
        columnMap[k] === 'delete' && this.getMappedValue(v, this.fields![columnMap[k]]));
      const legIsPresent = entries.some(([k,v]) =>
          columnMap[k] === 'gatheringEvent.leg[*]');
      const placeIsPresent = entries.some(([k,v]) =>
          columnMap[k] === 'namedPlaceID'
        || columnMap[k] === 'gatherings[*].namedPlaceID' // nimetty paikka
        || columnMap[k] === 'gatherings[*].geometry' // koordinaatit
        || columnMap[k] === 'gatherings[*].locality' // paikannimet
      );
      return (legIsPresent && placeIsPresent) || isDelete;
    })
  );

  onFileChange(event: Event) {
    this.fileLoading = true;
    this.valid = false;
    this.errors = undefined;
    this.parsedData = undefined;
    this.isGisImport = undefined;

    this.spreadsheetFacade.goToStep(Step.importingFile);
    this.fileLoaderSub = this.fileService.load(event, [ ...this.spreadSheetService.validTypes(), ...GeoConvertService.validTypes ] ).pipe(
      catchError((e) => {
        this.spreadsheetFacade.goToStep(e === FileService.ERROR_INVALID_TYPE ? Step.invalidFileType : Step.empty);
        return of(null);
      }),
      switchMap(content => {
        if (!content || content && this.spreadSheetService.validTypes().includes(content.type)) {
          return of(content);
        }

        const formData = new FormData();
        formData.append('file', new Blob([content.content], { type: content.type }), content.filename);
        return this.geoConvertService.geoConvertToCSV$(formData).pipe(
          switchMap((res: Blob) => this.fileService.loadFile(res as File)),
          map(file => ({ ...file, filename: content.filename, isGIS: true })),
        );
      }),
      switchMap((content: FileLoad | null) => forkJoin([
        of(content),
        this.spreadSheetService.findFormIdFromFilename(content?.filename!),
        this._forms
      ]))
    ).subscribe(([content, formID, forms]) => {
      this.formID = formID;
      if (formID && !forms.includes(formID)) {
        this.spreadsheetFacade.goToStep(Step.invalidFormId);
      } else if (instanceOfFileLoad(content)) {
        this.bstr = content.content;
        this.mimeType = content.type;
        this.isGisImport = !!content.isGIS;
        this.spreadsheetFacade.setFilename(content.filename);
        this.initForm();
      }
      this.fileLoading = false;
    });
  }

  initForm() {
    if (!this.formID) {
      this.cdr.markForCheck();
      return;
    }
    this.formService.getForm(this.formID)
      .subscribe(form => {
        const baseFields = [{
          parent: '',
          required: false,
          isArray: false,
          type: 'string',
          key: VALUE_IGNORE,
          label: 'ignore',
          fullLabel: 'ignore'
        }];

        this.form = form!;
        const combineOptions = this.excelToolService.getCombineOptions(form!);
        const isCsv = this.spreadSheetService.csvTypes().some(type => this.mimeType!.includes(type));
        const {data, errors} = this.spreadSheetService.loadSheet(this.bstr, {
          cellDates: !isCsv,
          raw: isCsv
        });
        this._onlyWithCount = this.form.options?.emptyOnNoCount === true ? true : this.onlyWithCount;
        this.bstr = undefined;
        this.hash = Hash.sha1(data);
        this.combineOptions = this.allowedCombineOptions ? combineOptions.filter(option => this.allowedCombineOptions.includes(option)) : combineOptions;

        if (this.combineOptions && this.combineOptions.length > 0 && this.combineOptions.indexOf(this.combineBy!) === -1) {
          this.combineBy = this.combineOptions[0];
        }

        if (this.partiallyUploadedFiles && this.partiallyUploadedFiles.indexOf(this.hash) > -1) {
          this.spreadsheetFacade.goToStep(Step.fileAlreadyUploadedPartially);
          this.cdr.markForCheck();
          return;
        } else if (this.uploadedFiles && this.uploadedFiles.indexOf(this.hash) > -1) {
          this.spreadsheetFacade.goToStep(Step.fileAlreadyUploaded);
          this.cdr.markForCheck();
          return;
        }

        if (Array.isArray(data) || data[0]) {
          this.header = data.shift();
          this.data = data;
        }

        this.excludedFromCopy = form.excludeFromCopy;
        this.fields = this.spreadSheetService.formToFlatFieldsLookUp(form, baseFields);
        if (this.isGisImport) {
          const tempHeader: {[key: string]: string} =  {};

          Object.entries(this.header || {}).forEach(([key, value]) => {
            tempHeader[key] = value === GIS_COORDINATE_FIELD ? COORDINATE_FIELD : value;
          });

          this.colMap = this.spreadSheetService.getColMapFromSheet(tempHeader, this.fields);
        } else {
          this.colMap = this.spreadSheetService.getColMapFromSheet(this.header!, this.fields);
        }
        this.origColMap = JSON.parse(JSON.stringify(this.colMap));

        this.initDataColumns();

        if (errors?.length > 0) {
          this.spreadsheetFacade.goToStep(Step.sheetLoadError);
          this.sheetLoadErrorMsg = errors[0];
        } else {
          this.spreadsheetFacade.goToStep(Step.colMapping);
        }
        this.cdr.markForCheck();
        setTimeout(() => {
          this.data = [...this.data as any];
          this.cdr.markForCheck();
        }, 1000);
      });
  }

  initDataColumns() {
    if (!this.header) {
      return;
    }
    this.translateService.get('excel.batch')
      .subscribe(label => {
        const rowLabel = this.translateService.instant('line');
        const columns: ImportTableColumn[] = [
          {prop: '_status', label: 'excel.import.status', sortable: false, width: 65, cellTemplate: this.statusColTpl},
          {prop: '_doc', label, sortable: false, width: 40, cellTemplate: this.valueColTpl},
          {prop: '_row', label: rowLabel, sortable: false, width: 40}
        ];
        Object.keys(this.header!).map(address => {
          columns.push({
            prop: address,
            label: this.header![address],
            sortable: false,
            cellTemplate: this.valueColTpl,
            externalLabel: EXTERNAL_LABEL.indexOf(this.colMap![address]) !== -1
          });
        });
        this.dataColumns = columns;
        this.cdr.markForCheck();
      });
  }

  formSelected(formID?: string) {
    this.formID = formID;
    this.initForm();
  }

  buttonLabel(place: 'save'|'temp') {
    switch (place) {
      case 'save':
        return this.form?.options?.saveLabel || 'haseka.form.savePublic';
      case 'temp':
        return this.form?.options?.draftLabel || 'haseka.form.savePrivate';
    }
  }

  mapCol(event: any) {
    this.colMap = {...this.colMap, [event.col]: event.key};
    this.mappingService.addUserColMapping({[event.userValue]: event.key});
  }

  colMappingDone(mapping: any) {
    if (this.checkEarlyValidation(this.data!, mapping)) {
      this.spreadsheetFacade.goToStep(Step.dataMapping);
      this.colMap = mapping;
    } else {
      this.spreadsheetFacade.clear();
      this.spreadsheetFacade.goToStep(Step.requiredFieldsNull);
    }
    this.cdr.markForCheck();
  }

  rowMappingDone(mappings?: any) {
    this.spreadsheetFacade.goToStep(Step.importReady);
    if (mappings) {
      this.mappingService.addUserValueMapping(mappings);
    }
    this.initParsedData();
    const skipped: number[] = [];
    const docs: Record<string, number> = {};
    if (this.parsedData) {
      let removed = 0;
      this.parsedData.forEach((data, idx) => {
        skipped.push(...data.skipped);
        const docNum = idx + 1;
        removed += data.document === null ? 1 : 0;
        Object.keys(data.rows).forEach(row => {
          docs[row] = docNum;
        });
      });

      this.docCnt = this.parsedData.length - removed;
    }
    this.mappedData = [
      ...this.data!.map((row, idx) => ({
        ...this.getMappedValues(row, this.colMap, this.fields),
        _status: skipped.indexOf(idx) !== -1 ? {status: 'ignore'} : {status: 'valid'},
        _doc: docs[idx],
        _row: idx + 2
      }))
    ];
    setTimeout(() => {
      this.cdr.detectChanges();
    }, 1);
    this.validate();
  }

  changeImportType(value: any) {
    if (value === false || value === true || value === 'true' || value === 'false') {
      this.onlyWithCount = value === true || value === 'true';
      this._onlyWithCount = this.onlyWithCount;
    } else {
      this.combineBy = value;
    }
    this.parsedData = undefined;
    this.rowMappingDone();
  }

  pathToField(path: string) {
    if (path.substring(0, 1) === '.') {
      path = path.substring(1);
    }
    return path.replace(/\[[0-9]+]/g, '[*]');
  }

  addMissingNamedPlaceGeometryToMapping(data: any) {
    let coordinateCol: string;
    let namedPlaceCol: string;

    Object.keys(this.colMap!).forEach(col => {
      if (this.colMap![col] === COORDINATE_FIELD) {
        coordinateCol = col;
      }

      if (this.colMap![col] === NAMEDPLACE_FIELD) {
        namedPlaceCol = col;
      }
    });

    const geometry: any = {};

    data.source?.document?.gatherings?.forEach((gathering: any) => {
      if (gathering.namedPlaceID && gathering.geometry) {
        geometry[gathering.namedPlaceID] = gathering.geometry;
      }
    });

    Object.keys(data.source.rows).forEach((key: any) => {
      if (!this.mappedData![key][coordinateCol] && geometry[this.mappedData![key][namedPlaceCol]]) {
        this.mappedData![key] = {
          ...this.mappedData![key],
          [coordinateCol]: geometry[this.mappedData![key][namedPlaceCol]]
        };
      }
    });
  }

  removeInvalidFromUserMapping(errors: any) {
    const userMappings = this.mappingService.getUserMappings();

    if (Object.keys(userMappings.value).length === 0) {
      return;
    }

    const newValues = Object.keys(errors).reduce((values, path) => {
      const field = this.pathToField(path);
      if (!values[field]) {
        return values;
      }

      const { [field]: removed, ...rest } = values;

      return rest;
    }, userMappings.value);

    this.mappingService.setUserMapping({
      ...userMappings,
      value: newValues,
    });
  }

  validate() {
    const userDataMap = Hash(this.mappingService.getUserMappings(), {algorithm: 'sha1'});
    const rowData = this.parsedData!.filter(data => data.document !== null);
    if (this.currentUserMappingHash !== userDataMap) {
      this.spreadsheetFacade.setMappingFilename('');
    }
    this.spreadsheetFacade.goToStep(Step.validating);
    this.showOnlyErroneous = false;
    let success = true;
    let skipped = false;
    this.total = this.parsedData!.length;
    this.current = 0;
    ObservableFrom(rowData).pipe(
      concatMap(data => this.augmentService.augmentDocument(data.document, this.excludedFromCopy)),
      toArray(),
      switchMap(documents => this.importService.startBatchJob(documents)),
      tap(job => this.job = job),
      switchMap(job => this.importService.waitToComplete(job, (status) => {
        this.current = status.processed;
        this.cdr.markForCheck();
      })),
      takeUntil(this.spreadsheetFacade.step$.pipe(
        filter(step => step !== Step.validating),
        map(() => skipped = true)
      )),
      map(({errors}) => rowData.map((data, idx) => ({
          source: data,
          result: (errors[idx] ? {_error: errors[idx]} : {})
        })))
    ).subscribe(
        (response: any) => {
          if (skipped) {
            return;
          }
          for (const data of response) {
            if (data.result._error) {
              success = false;
              Object.keys(data.source.rows).forEach(key => (this.mappedData as any)[key]['_status'] = {
                status: 'invalid',
                error: data.result._error
              });

              this.removeInvalidFromUserMapping(data.result._error);
            } else {
              this.addMissingNamedPlaceGeometryToMapping(data);
            }
          }
          this.mappedData = [...this.mappedData as any];
          this.cdr.markForCheck();
        },
        (err) => {
          this.valid = false;
          this.spreadsheetFacade.goToStep(Step.invalidData);
          this.cdr.markForCheck();
          this.logger.error('Import validation failed', err);
        },
        () => {
          if (skipped) {
            return;
          }
          this.valid = success;
          this.spreadsheetFacade.goToStep(success ? Step.importReady : Step.invalidData);
          this.cdr.markForCheck();
        }
      );
  }

  save(publicityRestrictions: PublicityRestrictions) {
    this.spreadsheetFacade.goToStep(Step.importing);
    this.showOnlyErroneous = false;
    let success = true;
    let skipped = false;
    let hadSuccess = false;
    let ticker = 0;
    this.total = this.parsedData!.length;
    this.current = 0;
    const add = Math.min(Math.floor(this.total / 2), 50);

    const rowData = this.parsedData!.filter(data => data.document !== null);

    this.importService.sendData(this.job!.id,  'MY.dataOriginSpreadsheetFile', publicityRestrictions).pipe(
      switchMap(() => this.importService.waitToComplete(this.job!, (status) => {
        ticker += add;
        this.current = status.processed === this.total ?
          status.processed:
          Math.min(Math.max(this.total - 1, 0), ticker);
        this.cdr.markForCheck();
      })),
      map(({errors}) => rowData.map((data, idx) => ({
          source: data,
          result: (errors[idx] ? {_error: errors[idx]} : {})
        }))),
      takeUntil(this.spreadsheetFacade.step$.pipe(
        filter(step => step !== Step.importing),
        map(() => skipped = true)
      )),
    ).subscribe(
        (response) => {
          if (skipped) {
            return;
          }
          for (const data of response) {
            if (data.result._error) {
              success = false;
              Object.keys(data.source.rows).forEach(key => (this.mappedData as any)[key]['_status'] = {
                status: 'error',
                error: data.result._error
              });
            } else {
              hadSuccess = true;
              Object.keys(data.source.rows).forEach(key => (this.mappedData as any)[key]['_status'] = {status: 'ok'});
            }
          }

          this.data = [...this.data!];
          this.cdr.markForCheck();
        },
        (err) => {
          success = false;
          const body = err.json();
          if (body.error && body.error.details) {
            this.errors = body.error.details;
          }
          this.cdr.markForCheck();
        },
        () => {
          if (skipped) {
            return;
          }
          if (success) {
            this.spreadsheetFacade.goToStep(Step.doneOk);
            this.valid = true;

            if (!this.form.options?.secondaryCopy) {
              this.uploadedFiles = this.uploadedFiles ? [...this.uploadedFiles, this.hash] : [this.hash];
            }

            this.translateService.get('excel.import.done')
              .subscribe(msg => this.toastsService.showSuccess(msg));
          } else {
            if (hadSuccess && !this.form.options?.secondaryCopy) {
              this.partiallyUploadedFiles = this.partiallyUploadedFiles ? [...this.partiallyUploadedFiles, this.hash] : [this.hash];
            }
            this.spreadsheetFacade.goToStep(Step.doneWithErrors);
            this.toastsService.showError(this.translateService.instant('excel.import.failed'));
          }
          this.latestFacade.update();
          this.cdr.markForCheck();
        }
      );
  }

  initParsedData() {
    this.parsedData = this.importService.flatFieldsToDocuments(
      this.data as any,
      this.colMap as any,
      this.fields as any,
      this.formID as any,
      this._onlyWithCount as any,
      this.combineBy
    );
  }

  saveUserMapping() {
    if (!this.mappingService.hasUserMapping()) {
      return;
    }
    this.dialogService.prompt(this.translateService.instant('filename')).pipe(
      filter(value => !!value),
      switchMap(filename => this.mappingFileService.save(filename as any, this.mappingService.getUserMappings()))
    ).subscribe(() => {});
  }

  useUserMapping(value: IUserMappingFile) {
    this.spreadsheetFacade.setMappingFilename(value.filename);
    this.mappingService.setUserMapping(value.mappings);
    this.userColToColMap();
    this.parsedData = undefined;
    this.spreadsheetFacade.hasUserMapping(this.mappingService.hasUserMapping());
    this.currentUserMappingHash = Hash(value.mappings, {algorithm: 'sha1'});
  }

  userMappingLoadingFailed() {
    this.toastsService.showError(this.translateService.instant('excel.mapping.load.failed'));
  }

  userColToColMap() {
    if (!this.header || !this.colMap) {
      return;
    }
    const result = {...this.header};
    Object.keys(result).forEach(key => {
      result[key] = this.mappingService.colMap(result[key]) || (this.colMap as any)[key];
    });
    this.colMap = result;
  }

  clearUserMapping() {
    this.dialogService.confirm(this.translateService.instant('excel.map.delete'))
      .subscribe((result) => {
        if (result) {
          this.spreadsheetFacade.setMappingFilename('');
          this.spreadsheetFacade.goToStep(Step.empty);
          this.mappingService.clearUserMapping();
        }
      });
  }

  clearFile() {
    this.spreadsheetFacade.setFilename('');
    this.bstr = undefined;
  }

  activate(step: Step) {
    if (step === Step.dataMapping) {
      this.mappingService.clearUserValueMapping();
      this.valueMap = {};
    } else if (step === Step.colMapping || step === Step.empty) {
      this.mappingService.clearUserMapping();
      this.spreadsheetFacade.setMappingFilename('');
      this.colMap = JSON.parse(JSON.stringify(this.origColMap));
      this.valueMap = {};
      if (step === Step.empty) {
        this.spreadsheetFacade.setFilename('');
      }
    }
    this.spreadsheetFacade.goToStep(step);
    this.cdr.markForCheck();
  }

  openMapModal() {
    this.modal = this.modalService.show(this.mapModal, {size: 'lg'});
  }

  closeMapModal() {
    this.modal?.hide();
  }

  canDeactivate() {
    if (this.spreadsheetFacade.canDeactivateStatus === true) {
      return true;
    } else {
      return this.dialogService.confirm(
        this.translate.instant('haseka.form.discardConfirm'),
        this.translate.instant('haseka.form.leaveConfirm.confirm')
      );
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  preventLeave($event: any) {
    if (this.spreadsheetFacade.canDeactivateStatus === false) {
      $event.returnValue = this.spreadsheetFacade.canDeactivateStatus;
    }
  }

  private getMappedValues(row: any, mapping: any, fields: any) {
    const cols = Object.keys(mapping);
    const result = {};
    cols.forEach((col) => {
      if (row[col] === undefined) {
        return;
      }
      const field = fields[mapping[col]];
      const value = this.mappingService.getLabel(
        this.getMappedValue(row[col], field),
        field
      );
      if (!this.importService.hasValue(value)) {
        return;
      }
      if (typeof value === 'object' && value[MappingService.mergeKey]) {
        (result as any)[col] = value[MappingService.mergeKey][Object.keys(value[MappingService.mergeKey])[0]];
      } else {
        (result as any)[col] = value;
      }
    });
    return result;
  }

  private getMappedValue(rawValue: any, field: IFormField) {
    return this.mappingService.map(this.mappingService.rawValueToArray(rawValue, field), field, true);
  }
}
