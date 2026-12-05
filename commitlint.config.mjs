// Commit messages follow Conventional Commits (https://www.conventionalcommits.org):
// "feat: …", "fix(split): …", "chore: …". Checked by the commit-msg hook (lefthook.yml);
// release-it builds CHANGELOG.md and the next version number from them.
export default { extends: ['@commitlint/config-conventional'] }
