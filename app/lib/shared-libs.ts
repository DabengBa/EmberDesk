import Fuse from 'fuse.js';
import DOMPurify from 'dompurify';
import css from '@adobe/css-tools';
import { isProbablyReaderable, Readability } from '@mozilla/readability';
import seedrandom from 'seedrandom';
import * as chevrotain from 'chevrotain';
import { gzip } from 'fflate';
import { hljs } from './hljs';

export {
    chevrotain,
    css,
    DOMPurify,
    Fuse,
    gzip,
    hljs,
    isProbablyReaderable,
    Readability,
    seedrandom,
};
