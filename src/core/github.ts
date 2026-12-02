// GitHub repository URLs, as people paste them (pure).

const NAME = /^[A-Za-z0-9_.-]+$/;

/**
 * The repository a pasted GitHub link points at, as "https://github.com/<owner>/<repo>",
 * or null when it isn't one. Takes the forms people copy: with or without the
 * scheme or "www.", a ".git" clone URL, an SSH clone URL, or a link to a
 * branch, folder or file inside the repository.
 */
export function githubRepoUrl(text: string): string | null {
    let s = text.trim();
    const ssh = /^git@github\.com:(.+)$/i.exec(s);
    if (ssh) {
        s = ssh[1];
    } else {
        const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.+)$/i.exec(s);
        if (!m)
            return null;
        s = m[1];
    }
    s = s.replace(/[?#].*$/, '');
    const [owner, rawRepo] = s.split('/');
    const repo = rawRepo?.replace(/\.git$/i, '');
    if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo) || /^\.+$/.test(owner) || /^\.+$/.test(repo))
        return null;
    return `https://github.com/${owner}/${repo}`;
}

/** "owner/repo" for a URL from githubRepoUrl(). */
export function repoLabel(url: string): string {
    return url.replace(/^https:\/\/github\.com\//, '');
}
