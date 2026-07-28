#!/usr/bin/env node
import { hostname } from 'node:os';
import { greet } from './index.js';

const target = process.argv[2] ?? hostname();
console.log(greet(target));
