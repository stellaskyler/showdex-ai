import { describe, expect, it } from 'vitest';
import { DefaultShowdexSettings } from '@showdex/consts/hydro';
import { type ShowdexSettings } from '@showdex/interfaces/app';
import { dehydrateSettings } from './dehydrateSettings';

const settingsWithKey = (apiKey: string): ShowdexSettings => ({
  ...DefaultShowdexSettings,
  advisor: {
    ...DefaultShowdexSettings.advisor,
    enabled: true,
    apiKey,
  },
});

describe('dehydrateSettings()', () => {
  it('never serializes the advisor API key', () => {
    // this is a security property, not a nicety: dehydrated settings are meant to be copied & pasted between
    // users, so a key leaking into this string would be a key leaked to whoever it's shared with
    const apiKey = 'sk-ant-api03-notarealkey';
    const output = dehydrateSettings(settingsWithKey(apiKey));

    expect(output).toBeTruthy();
    expect(output).not.toContain(apiKey);
    expect(output).not.toContain('sk-ant');
  });

  it('still serializes the rest of the advisor settings', () => {
    const output = dehydrateSettings(settingsWithKey('sk-ant-api03-notarealkey'));

    // `ad` is the advisor group opcode; `enb~y` is enabled=true
    expect(output).toContain('ad:');
    expect(output).toContain('enb~y');
  });

  it('does not emit an opcode for the API key', () => {
    const output = dehydrateSettings(settingsWithKey('sk-ant-api03-notarealkey'));
    const [, advisorGroup = ''] = /(?:^|;)ad:([^;]*)/.exec(output) || [];

    expect(advisorGroup).toBeTruthy();
    expect(advisorGroup.split('|').some((pair) => pair.startsWith('undefined~'))).toBe(false);
  });
});
