import { 
    describe as vitestDescribe, 
    test as vitestTest, 
    expect as vitestExpect 
} from 'vitest';
import { configure } from '@testing-library/react';

// Full-score renders can delay IndexedDB callbacks on shared CI runners.
configure({ asyncUtilTimeout: 5000 });

// Redirect Jest functions to Vitest
globalThis.describe = vitestDescribe;
globalThis.test = vitestTest;
globalThis.it = vitestTest; // Alias for `it` if used in tests
globalThis.expect = vitestExpect;
