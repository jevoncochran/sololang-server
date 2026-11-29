import { corsOrigins } from './cors-origins';

describe('corsOrigins', () => {
  const strings = (list: (string | RegExp)[]) =>
    list.filter((origin): origin is string => typeof origin === 'string');

  it('always allows any localhost port, with or without a setting', () => {
    for (const setting of [undefined, '', '   ']) {
      const [localhost, ...rest] = corsOrigins(setting);
      expect(localhost).toBeInstanceOf(RegExp);
      expect((localhost as RegExp).test('http://localhost:5174')).toBe(true);
      expect((localhost as RegExp).test('http://localhost.evil.com:80')).toBe(
        false,
      );
      expect(rest).toEqual([]);
    }
  });

  it('adds each listed origin', () => {
    expect(
      strings(
        corsOrigins('https://sololang.pages.dev, https://app.example.com'),
      ),
    ).toEqual(['https://sololang.pages.dev', 'https://app.example.com']);
  });

  it('ignores a trailing slash, a path, and letter case', () => {
    expect(
      strings(
        corsOrigins('https://SoloLang.pages.dev/,https://app.example.com/home'),
      ),
    ).toEqual(['https://sololang.pages.dev', 'https://app.example.com']);
  });

  it('skips empty entries and repeats', () => {
    expect(
      strings(
        corsOrigins(
          'https://a.example.com,, ,https://a.example.com/,https://b.example.com',
        ),
      ),
    ).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('keeps a port when one is given', () => {
    expect(strings(corsOrigins('https://staging.example.com:8443'))).toEqual([
      'https://staging.example.com:8443',
    ]);
  });

  it('refuses an entry that is not a full URL, naming it', () => {
    expect(() => corsOrigins('sololang.pages.dev')).toThrow(
      /not a full URL: "sololang\.pages\.dev"/,
    );
    expect(() => corsOrigins('https://ok.example.com, nonsense')).toThrow(
      /"nonsense"/,
    );
  });
});
