/**
 * @file `AdvisorSettingsPane.tsx`
 * @since 1.4.1
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from 'react-final-form';
import cx from 'classnames';
import { Segmented, Switch, TextField } from '@showdex/components/form';
import { type ShowdexAdvisorSettings } from '@showdex/interfaces/app';
import styles from './SettingsPane.module.scss';

export interface AdvisorSettingsPaneProps {
  className?: string;
  style?: React.CSSProperties;
  inBattle?: boolean;
}

export const AdvisorSettingsPane = ({
  className,
  style,
  inBattle,
}: AdvisorSettingsPaneProps): React.JSX.Element => {
  const { t } = useTranslation('settings');

  return (
    <div
      className={cx(styles.settingsGroup, className)}
      style={style}
    >
      <div className={styles.settingsGroupTitle}>
        {t('pane.sections.primary.advisor', 'AI Advisor')}
      </div>

      <div className={styles.settingsGroupFields}>
        <Field<ShowdexAdvisorSettings['enabled']>
          name="advisor.enabled"
          component={Switch}
          className={cx(styles.field, styles.switchField)}
          label={t('advisor.enabled.label', 'Show AI Advisor') as React.ReactNode}
          tooltip={(
            <div className={styles.tooltipContent}>
              Adds a panel to the Calcdex that tells you what to do each turn.
              <br />
              <br />
              Requires your own <strong>Anthropic API key</strong>, below.
            </div>
          )}
        />

        <Field<ShowdexAdvisorSettings['apiKey']>
          name="advisor.apiKey"
          component={TextField}
          className={cx(styles.field, styles.textField)}
          inputClassName={styles.textFieldInput}
          label={t('advisor.apiKey.label', 'Anthropic API Key')}
          hint="sk-ant-..."
          type="password"
          autoComplete="off"
          monospace
          tooltip={(
            <div className={styles.tooltipContent}>
              Get one at <strong>console.anthropic.com</strong>.
              <br />
              <br />
              Stored on this device only &amp; sent only to Anthropic. It&apos;s deliberately
              <br />
              left out of exported settings so you can&apos;t leak it by sharing them.
              <br />
              <br />
              Showdex runs inside Showdown&apos;s page, so use a
              <br />
              dedicated key with a spend limit &mdash; not your main one.
            </div>
          )}
        />

        <Field<ShowdexAdvisorSettings['model']>
          name="advisor.model"
          component={Segmented}
          className={styles.field}
          label={t('advisor.model.label', 'Model') as React.ReactNode}
          labelPosition={inBattle ? 'top' : 'left'}
          options={[{
            label: 'Opus',
            tooltip: (
              <div className={styles.tooltipContent}>
                <strong>claude-opus-5</strong>
                <br />
                Best play quality. Recommended.
              </div>
            ),
            value: 'claude-opus-5',
          }, {
            label: 'Sonnet',
            tooltip: (
              <div className={styles.tooltipContent}>
                <strong>claude-sonnet-5</strong>
                <br />
                Cheaper &amp; quicker, noticeably weaker in messy positions.
              </div>
            ),
            value: 'claude-sonnet-5',
          }]}
        />

        <Field<ShowdexAdvisorSettings['effort']>
          name="advisor.effort"
          component={Segmented}
          className={styles.field}
          label={t('advisor.effort.label', 'Thinking') as React.ReactNode}
          labelPosition={inBattle ? 'top' : 'left'}
          options={[{
            label: 'Quick',
            tooltip: (
              <div className={styles.tooltipContent}>
                Fastest &amp; cheapest. Fine for obvious turns.
              </div>
            ),
            value: 'low',
          }, {
            label: 'Normal',
            tooltip: (
              <div className={styles.tooltipContent}>
                Good balance. Recommended for ladder.
              </div>
            ),
            value: 'medium',
          }, {
            label: 'Deep',
            tooltip: (
              <div className={styles.tooltipContent}>
                Thinks harder about endgames &amp; prediction. Slower.
              </div>
            ),
            value: 'high',
          }, {
            label: 'Max',
            tooltip: (
              <div className={styles.tooltipContent}>
                Longest deliberation. Best for tournament games where
                <br />
                you can afford to wait a few seconds.
              </div>
            ),
            value: 'max',
          }]}
        />

        <Field<ShowdexAdvisorSettings['contextDepth']>
          name="advisor.contextDepth"
          component={Segmented}
          className={styles.field}
          label={t('advisor.contextDepth.label', 'Context') as React.ReactNode}
          labelPosition={inBattle ? 'top' : 'left'}
          options={[{
            label: 'Full',
            tooltip: (
              <div className={styles.tooltipContent}>
                Sends everything Showdex knows: candidate sets &amp; usage
                <br />
                percentages for every unrevealed Pokémon on both benches,
                <br />
                stat modifier breakdowns, counters, volatiles &amp; the
                <br />
                calculator&apos;s full descriptions.
                <br />
                <br />
                Best advice. Roughly <strong>$0.05/turn</strong> on Opus.
              </div>
            ),
            value: 'full',
          }, {
            label: 'Focused',
            tooltip: (
              <div className={styles.tooltipContent}>
                Keeps all of that for the two active Pokémon &amp; your
                <br />
                switch-in options, but slims the benched Pokémon down to
                <br />
                species, HP, status &amp; known moves.
                <br />
                <br />
                Roughly <strong>half the cost</strong>, slightly worse at long-range planning.
              </div>
            ),
            value: 'focused',
          }]}
        />

        <Field<ShowdexAdvisorSettings['autoAdvise']>
          name="advisor.autoAdvise"
          component={Switch}
          className={cx(styles.field, styles.switchField)}
          label={t('advisor.autoAdvise.label', 'Auto-Ask Each Turn') as React.ReactNode}
          tooltip={(
            <div className={styles.tooltipContent}>
              Requests advice automatically whenever the turn changes.
              <br />
              <br />
              Convenient, but you pay for a request every turn &mdash; including
              <br />
              the ones where the play is obvious. Off by default.
            </div>
          )}
        />

        <Field<ShowdexAdvisorSettings['showReasoning']>
          name="advisor.showReasoning"
          component={Switch}
          className={cx(styles.field, styles.switchField)}
          label={t('advisor.showReasoning.label', 'Show Reasoning') as React.ReactNode}
          tooltip={(
            <div className={styles.tooltipContent}>
              Shows the explanation, expected opponent play &amp; risk
              <br />
              alongside the recommendation.
            </div>
          )}
        />

        <Field<ShowdexAdvisorSettings['showAlternatives']>
          name="advisor.showAlternatives"
          component={Switch}
          className={cx(styles.field, styles.switchField)}
          label={t('advisor.showAlternatives.label', 'Show Alternatives') as React.ReactNode}
          tooltip={(
            <div className={styles.tooltipContent}>
              Lists the other lines that were considered &amp; why they lost out.
            </div>
          )}
        />

        <Field<ShowdexAdvisorSettings['showUsage']>
          name="advisor.showUsage"
          component={Switch}
          className={cx(styles.field, styles.switchField)}
          label={t('advisor.showUsage.label', 'Show Token Usage') as React.ReactNode}
          tooltip={(
            <div className={styles.tooltipContent}>
              Shows input/output tokens per request, so you can
              <br />
              keep an eye on what a game costs you.
            </div>
          )}
        />
      </div>
    </div>
  );
};
