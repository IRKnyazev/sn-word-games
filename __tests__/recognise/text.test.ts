import {recognisedText} from '../../src/recognise/text';

describe('recognisedText', () => {
  it('takes a string as it is', () => {
    expect(recognisedText('TENT')).toBe('TENT');
  });

  it('takes the text of an object that has one', () => {
    expect(recognisedText({text: 'SEA'})).toBe('SEA');
    expect(recognisedText({text: null})).toBe('');
  });

  it('writes anything else as JSON, and nothing as empty', () => {
    expect(recognisedText([1, 2])).toBe('[1,2]');
    expect(recognisedText(null)).toBe('');
    expect(recognisedText(undefined)).toBe('');
  });
});
