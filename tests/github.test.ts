import {describe, expect, it} from 'vitest';

import {githubRepoUrl, repoLabel} from '../src/core/github.js';

describe('githubRepoUrl', () => {
    it('takes the forms people paste', () => {
        for (const text of [
            'https://github.com/owner/omarchy-x-theme',
            '  https://github.com/owner/omarchy-x-theme/  ',
            'http://www.github.com/owner/omarchy-x-theme.git',
            'github.com/owner/omarchy-x-theme',
            'git@github.com:owner/omarchy-x-theme.git',
            'https://github.com/owner/omarchy-x-theme/tree/main/backgrounds',
            'https://github.com/owner/omarchy-x-theme?tab=readme-ov-file#install',
        ])
            expect(githubRepoUrl(text)).toBe('https://github.com/owner/omarchy-x-theme');
    });

    it('refuses anything else', () => {
        for (const text of ['', 'tokyo night', 'https://github.com/owner', 'https://gitlab.com/a/b',
            'https://github.com/../b', 'https://github.com/a b/c', 'https://evil.com/github.com/a/b'])
            expect(githubRepoUrl(text)).toBeNull();
    });

    it('labels a repository by owner and name', () => {
        expect(repoLabel('https://github.com/owner/repo')).toBe('owner/repo');
    });
});
