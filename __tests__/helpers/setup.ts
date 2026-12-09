/** Run before every test file: nothing kept in memory leaks between tests. */
import {clearReadingCache} from '../../src/recognise/cache';

beforeEach(() => clearReadingCache());
