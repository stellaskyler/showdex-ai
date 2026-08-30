/**
 * @file `AdvisorCalc.tsx`
 * @since 1.4.1
 */

import * as React from 'react';
import cx from 'classnames';
import { BaseButton } from '@showdex/components/ui';
import { useColorScheme, useShowdexSettings } from '@showdex/redux/store';
import { useCalcdexContext } from '../CalcdexContext';
import { useAdvisor } from './useAdvisor';
import styles from './AdvisorCalc.module.scss';

export interface AdvisorCalcProps {
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Maps a confidence score onto a coarse bucket, so the UI can color it without pretending 61 vs. 64 means anything.
 *
 * @since 1.4.1
 */
const confidenceBucket = (
  confidence: number,
): 'high' | 'medium' | 'low' => {
  if (confidence >= 75) {
    return 'high';
  }

  return confidence >= 45 ? 'medium' : 'low';
};

/**
 * The "just tell me what to do" panel.
 *
 * * Renders nothing at all when the advisor is disabled, so it costs nothing for users who don't want it.
 *
 * @since 1.4.1
 */
export const AdvisorCalc = ({
  className,
  style,
}: AdvisorCalcProps): React.JSX.Element => {
  const colorScheme = useColorScheme();
  const { state } = useCalcdexContext();

  // the root settings, not the Calcdex-scoped ones the context hands out -- the calc needs the whole object
  const settings = useShowdexSettings();

  const {
    entry,
    snapshot,
    pending,
    stale,
    advise,
  } = useAdvisor(state, settings);

  const advisorSettings = settings?.advisor;

  if (!advisorSettings?.enabled) {
    return null;
  }

  const recommendation = stale ? null : entry?.recommendation;
  const hasKey = !!advisorSettings?.apiKey?.trim();

  return (
    <div
      className={cx(
        styles.container,
        !!colorScheme && styles[colorScheme],
        className,
      )}
      style={style}
    >
      <div className={styles.header}>
        <div className={styles.title}>
          AI Advisor
          {
            !!snapshot?.turn &&
            <span className={styles.turn}>
              {`Turn ${snapshot.turn}`}
            </span>
          }
        </div>

        <BaseButton
          className={cx(styles.askButton, pending && styles.pending)}
          display="block"
          aria-label="Ask the AI Advisor what to do"
          disabled={pending || !snapshot || !hasKey}
          onPress={advise}
        >
          {pending ? 'Thinking...' : (recommendation ? 'Re-ask' : 'What do I do?')}
        </BaseButton>
      </div>

      {
        !hasKey &&
        <div className={styles.notice}>
          Add your Anthropic API key in Showdex settings to turn this on.
        </div>
      }

      {
        (hasKey && !snapshot) &&
        <div className={styles.notice}>
          Waiting for an active battle you&apos;re playing in.
        </div>
      }

      {
        entry?.status === 'error' &&
        <div className={cx(styles.notice, styles.error)}>
          {entry.error}
        </div>
      }

      {
        (hasKey && !!snapshot && !recommendation && entry?.status !== 'error' && !pending) &&
        <div className={styles.notice}>
          {stale ? 'That advice was for a previous turn -- ask again.' : 'Tap the button for a read on this turn.'}
        </div>
      }

      {
        !!recommendation &&
        <div className={styles.result}>
          <div className={styles.action}>
            <span className={styles.actionType}>
              {recommendation.action === 'switch' ? 'SWITCH TO' : 'USE'}
            </span>

            <span className={styles.actionTarget}>
              {recommendation.target}
            </span>

            {
              !!recommendation.terastallize &&
              <span className={styles.tera}>
                + TERA
              </span>
            }
          </div>

          <div className={styles.summary}>
            {recommendation.summary}
          </div>

          <div className={styles.meta}>
            <span
              className={cx(
                styles.confidence,
                styles[confidenceBucket(recommendation.confidence)],
              )}
            >
              {`${recommendation.confidence}% confident`}
            </span>

            {
              (advisorSettings.showUsage && !!entry?.usage?.outputTokens) &&
              <span className={styles.usage}>
                {`${entry.usage.inputTokens ?? 0} in / ${entry.usage.outputTokens} out`}
              </span>
            }
          </div>

          {
            (advisorSettings.showReasoning && !!recommendation.reasoning) &&
            <div className={styles.reasoning}>
              {recommendation.reasoning}
            </div>
          }

          {
            (advisorSettings.showReasoning && !!recommendation.expectedOpponentPlay) &&
            <div className={styles.detail}>
              <span className={styles.detailLabel}>They&apos;ll probably</span>
              {recommendation.expectedOpponentPlay}
            </div>
          }

          {
            (advisorSettings.showReasoning && !!recommendation.risk) &&
            <div className={cx(styles.detail, styles.riskDetail)}>
              <span className={styles.detailLabel}>Risk</span>
              {recommendation.risk}
            </div>
          }

          {
            (advisorSettings.showAlternatives && !!recommendation.alternatives?.length) &&
            <div className={styles.alternatives}>
              <div className={styles.detailLabel}>Also considered</div>

              {recommendation.alternatives.map((alt) => (
                <div key={`AdvisorCalc:Alt:${alt.action}:${alt.target}`} className={styles.alternative}>
                  <span className={styles.altTarget}>
                    {alt.action === 'switch' ? `Switch ${alt.target}` : alt.target}
                  </span>
                  <span className={styles.altWhy}>{alt.why}</span>
                </div>
              ))}
            </div>
          }
        </div>
      }
    </div>
  );
};
