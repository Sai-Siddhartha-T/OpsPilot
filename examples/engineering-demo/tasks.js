// Each topic has five independent tasks with a fresh repository and commit.
export const topics = [
  ['sum', 'Return the sum of an array of numbers.', 'return input.reduce((a, b) => a + b, 0);', [[[], 0], [[1, 2, 3], 6], [[-2, 4], 2]]],
  ['median', 'Return the median of a numeric array, or null when empty.', 'if (!input.length) return null; const a = [...input].sort((x,y) => x-y); const m = Math.floor(a.length/2); return a.length % 2 ? a[m] : (a[m-1]+a[m])/2;', [[[], null], [[3, 1, 2], 2], [[4, 2], 3]]],
  ['unique', 'Remove duplicate values while preserving their first occurrence.', 'return [...new Set(input)];', [[[1, 1, 2], [1, 2]], [[], []], [['b', 'a', 'b'], ['b', 'a']]]],
  ['chunks', 'Split an array into chunks of two.', 'return Array.from({length: Math.ceil(input.length/2)}, (_, i) => input.slice(i*2, i*2+2));', [[[1, 2, 3], [[1, 2], [3]]], [[], []], [[1, 2], [[1, 2]]]]],
  ['reverse', 'Reverse an array without modifying the input.', 'return [...input].reverse();', [[[1, 2], [2, 1]], [[], []], [['a', 'b', 'c'], ['c', 'b', 'a']]]],
  ['compact', 'Remove null and undefined values while preserving zero and false.', 'return input.filter(x => x != null);', [[[null, 0, false], [0, false]], [[1, null, 2], [1, 2]], [[], []]]],
  ['frequencies', 'Count occurrences of strings in an array.', 'return input.reduce((a, x) => ({...a, [x]: (a[x] || 0)+1}), {});', [[['a', 'a', 'b'], {a: 2, b: 1}], [[], {}], [['x'], {x: 1}]]],
  ['range', 'Return integers from zero up to but excluding the input.', 'return Array.from({length: Math.max(0, input)}, (_, i) => i);', [[3, [0, 1, 2]], [0, []], [1, [0]]]],
  ['slug', 'Lowercase a string and replace runs of whitespace with hyphens after trimming.', "return input.trim().toLowerCase().replace(/\\s+/g, '-');", [[' Hello World ', 'hello-world'], ['', ''], ['A  B', 'a-b']]],
  ['words', 'Count whitespace separated words, treating blank input as zero.', 'return input.trim() ? input.trim().split(/\\s+/).length : 0;', [['one two', 2], ['  ', 0], [' a  b c ', 3]]],
  ['capitalize', 'Uppercase the first character and preserve the rest.', 'return input ? input[0].toUpperCase()+input.slice(1) : input;', [['hello', 'Hello'], ['', ''], ['aBC', 'ABC']]],
  ['truncate', 'Limit a string to its first five characters.', 'return input.slice(0, 5);', [['abcdef', 'abcde'], ['a', 'a'], ['', '']]],
  ['palindrome', 'Check whether a string reads identically in reverse, ignoring case.', "const s = input.toLowerCase(); return s === [...s].reverse().join('');", [['Level', true], ['hello', false], ['', true]]],
  ['vowels', 'Count English vowels in a string without regard to case.', "return (input.match(/[aeiou]/gi) || []).length;", [['Hello', 2], ['', 0], ['AEI', 3]]],
  ['clamp', 'Clamp a number to the inclusive range zero to ten.', 'return Math.min(10, Math.max(0, input));', [[12, 10], [-2, 0], [4, 4]]],
  ['round', 'Round a number to two decimal places.', 'return Math.round(input * 100) / 100;', [[1.234, 1.23], [2.999, 3], [-1.234, -1.23]]],
  ['even', 'Return whether an integer is even.', 'return input % 2 === 0;', [[2, true], [3, false], [-4, true]]],
  ['factorial', 'Return the factorial of a nonnegative integer.', 'let n = 1; for (let i=2; i<=input; i++) n *= i; return n;', [[0, 1], [4, 24], [3, 6]]],
  ['keys', 'Return the sorted keys of an object.', 'return Object.keys(input).sort();', [[{b: 2, a: 1}, ['a', 'b']], [{}, []], [{x: 0}, ['x']]]],
  ['values', 'Return object values in insertion order.', 'return Object.values(input);', [[{a: 1, b: 2}, [1, 2]], [{}, []], [{x: false}, [false]]]],
];

export const kinds = ['bug', 'feature', 'refactor', 'documentation', 'tests'];
export const tasks = topics.flatMap(([name, description, body, cases]) =>
  kinds.map((kind) => ({ id: name + '-' + kind, name, kind, description, body, cases }))
);
