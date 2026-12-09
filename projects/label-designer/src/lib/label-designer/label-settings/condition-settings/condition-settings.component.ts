import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FieldType, ILabelRule, ILabelCondition, ILabelField } from '../../../label-designer.interface';

/**
 * @internal
 */
@Component({
  selector: 'll-condition-settings',
  templateUrl: './condition-settings.component.html',
  styleUrls: ['./condition-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ConditionSettingsComponent {
  @Input() condition?: ILabelCondition;
  @Input() set availableFields(fields: ILabelField[]) {
    this.allFields = fields.filter(field => field.field && field.type !== FieldType.text && field.type !== FieldType.qrCode);
  }
  @Output() conditionChange = new EventEmitter<ILabelCondition | undefined>();

  allFields: ILabelField[] = [];

  addCondition(): void {
    if (!this.allFields.length) {
      return;
    }

    this.setCondition({
      operator: this.condition?.operator || 'and',
      rules: [
        ...(this.condition?.rules || []),
        {field: this.allFields[0].field, operator: 'hasValue'}
      ]
    });
  }

  updateOperator(operator: ILabelCondition['operator']): void {
    if (this.condition) {
      this.setCondition({...this.condition, operator});
    }
  }

  updateRuleField(ruleIdx: number, field: string): void {
    this.updateRule(ruleIdx, {field});
  }

  updateRuleOperator(ruleIdx: number, operator: ILabelRule['operator']): void {
    let values= this.condition?.rules[ruleIdx].values;
    if (operator === 'hasValue' || operator === 'hasNoValue') {
      values = undefined;
    } else if (!values || !values.length) {
      values = [''];
    }
    this.updateRule(ruleIdx, {operator, values});
  }

  updateRuleValue(ruleIdx: number, valueIdx: number, value: string): void {
    const values = (this.condition?.rules[ruleIdx].values || []).map((val, idx) =>
      idx === valueIdx ? value : val
    );
    this.updateRule(ruleIdx, {values});
  }

  addRuleValue(ruleIdx: number): void {
    const values = [...(this.condition?.rules[ruleIdx].values || []), ''];
    this.updateRule(ruleIdx, {values});
  }

  removeRuleValue(ruleIdx: number, valueIdx: number): void {
    const values = (this.condition?.rules[ruleIdx].values || []).filter((_, idx) => idx !== valueIdx);
    this.updateRule(ruleIdx, {values});
  }

  removeCondition(idx: number): void {
    if (!this.condition) {
      return;
    }
    const rules = this.condition.rules.filter((_, ruleIdx) => ruleIdx !== idx);
    this.setCondition(rules.length ? {...this.condition, rules} : undefined);
  }

  private updateRule(idx: number, update: Partial<ILabelRule>): void {
    if (!this.condition) {
      return;
    }

    this.setCondition({
      ...this.condition,
      rules: this.condition.rules.map((rule, ruleIdx) =>
        ruleIdx === idx ? {...rule, ...update} : rule
      )
    });
  }

  private setCondition(condition: ILabelCondition | undefined): void {
    this.condition = condition;
    this.conditionChange.emit(condition);
  }
}
