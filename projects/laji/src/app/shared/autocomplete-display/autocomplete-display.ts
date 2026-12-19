import type { components } from 'projects/laji-api-client/generated/api';
import { highlightName, TextSegment } from './highlight-name';

type TaxonAutocompleteResponse = components['schemas']['TaxonAutocompleteResponse'];

export type HighlightedName = TextSegment[];

export type DisplayPartRole = 'primary' | 'second' | 'third';

export interface DisplayPart {
  role: DisplayPartRole;
  prefix?: string;
  name: HighlightedName;
  italic?: boolean;
  suffix?: string;
}

export interface AutocompleteDisplayMeta {
  taxonRank?: string;
  informalGroupIds: string[];
  flag: 'finnish' | 'gbif' | 'none';
}

export interface AutocompleteDisplay {
  parts: DisplayPart[];
  meta: AutocompleteDisplayMeta;
}

export const displayPartRoleClasses: Record<DisplayPartRole, string> = {
  primary: '',
  second: 'taxon-second-element',
  third: 'taxon-third-element'
};

export const buildAutocompleteDisplay = (taxon: TaxonAutocompleteResponse, search: string): AutocompleteDisplay => {
  const scientific = (role: DisplayPartRole, prefix?: string, suffix?: string): DisplayPart => ({
    role, prefix, suffix, name: highlightName(taxon.scientificName, search, true), italic: !!taxon.cursiveName
  });
  const vernacular = (role: DisplayPartRole, prefix?: string, suffix?: string): DisplayPart => ({
    role, prefix, suffix, name: highlightName(taxon.vernacularName, search)
  });
  const matching = (role: DisplayPartRole, prefix?: string, suffix?: string): DisplayPart => ({
    role, prefix, suffix, name: highlightName(taxon.matchingName, search)
  });

  let parts: DisplayPart[];
  switch (taxon.nameType) {
    case 'MX.scientificName':
      parts = [scientific('primary')];
      break;
    case 'MX.birdlifeCode':
    case 'MX.euringCode':
      parts = [matching('primary'), scientific('second', ' - ')];
      break;
    case 'MX.vernacularName':
      parts = taxon.vernacularName
        ? [vernacular('primary'), scientific('second', ' - ')]
        : [scientific('primary'), matching('second', ' (', ') - '), scientific('third')];
      break;
    case 'MX.alternativeVernacularName':
    case 'MX.obsoleteVernacularName':
    case 'MX.tradeName':
      parts = taxon.vernacularName
        ? [vernacular('primary'), matching('second', ' - (', ') - '), scientific('third')]
        : [scientific('primary'), matching('second', ' (', ') - '), scientific('third')];
      break;
    case 'MX.colloquialVernacularName':
      parts = taxon.vernacularName
        ? [vernacular('primary'), scientific('second', ' - '), matching('third', ' (', ') ')]
        : [scientific('primary'), matching('second', ' (', ')')];
      break;
    default:
      parts = [scientific('primary'), matching('second', ' (', ')')];
  }

  return {
    parts,
    meta: {
      taxonRank: taxon.taxonRank,
      informalGroupIds: (taxon.informalGroups || []).map(group => group.id),
      flag: taxon.finnish ? 'finnish' : taxon.checklist === 'MR.2' ? 'gbif' : 'none'
    }
  };
};

const escapeHtml = (text: string): string => text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const flagClasses: Record<AutocompleteDisplayMeta['flag'], string> = {
  finnish: 'autocomplete-small-flag finnish-flag',
  gbif: 'autocomplete-small-flag no-border gbif-icon',
  none: 'autocomplete-small-flag no-border'
};

const renderPartHtml = (part: DisplayPart): string => {
  const name = part.name.map(segment => segment.bold ? `<b>${escapeHtml(segment.text)}</b>` : escapeHtml(segment.text)).join('');
  const roleClass = displayPartRoleClasses[part.role];
  return `<span${roleClass ? ` class="${roleClass}"` : ''}>`
    + escapeHtml(part.prefix || '')
    + (part.italic ? `<i>${name}</i>` : name)
    + escapeHtml(part.suffix || '')
    + '</span>';
};

/**
 * @param taxonRankLabel Translated label of the taxon rank. Rank is omitted if not given.
 */
export const renderAutocompleteDisplayHtml = (display: AutocompleteDisplay, taxonRankLabel?: string): string => {
  const groupClasses = ['container-taxon-group', 'informal-group-image', ...display.meta.informalGroupIds].map(escapeHtml).join(' ');
  return display.parts.map(renderPartHtml).join('')
    + ' <span class="flag-taxonRank">'
    + (taxonRankLabel ? `(${escapeHtml(taxonRankLabel)}) ` : '')
    + '<span class="container-flag-taxonRank">'
    + `<span class="taxon-groups"><span class="${groupClasses}"></span></span>`
    + `<span class="${flagClasses[display.meta.flag]}"></span>`
    + '</span></span>';
};
