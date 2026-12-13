import { htmlToText } from '../../../src/email/outbound/mailer.service';

describe('htmlToText', () => {
  it('decodes entities so links in the plain-text part work', () => {
    expect(htmlToText('<p>Open <a href="x">http://h/verify-email?token&#x3D;abc&amp;x&#x3D;1</a></p>')).toBe(
      'Open http://h/verify-email?token=abc&x=1',
    );
  });
  it('keeps paragraph breaks', () => {
    expect(htmlToText('<p>One</p><p>Two</p>')).toBe('One\nTwo');
  });
});
