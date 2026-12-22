import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { textOf } from '../Component/textOf';

describe('textOf', () => {
  it('collects the text of highlighted code', () => {
    const children = [
      createElement('span', { key: 'a' }, 'def'),
      ' ',
      createElement('span', { key: 'b' }, ['add', createElement('span', { key: 'c' }, '()')]),
      '\n',
    ];
    expect(textOf(children)).toBe('def add()\n');
  });
});
