# Contribute to Studio

Fork cobalt-studio, test your change locally and open a pull request against the upstream repository.

To contribute a change to Cobalt Studio, fork [cobalt-studio](https://github.com/Amaretto-Software-Labs/cobalt-studio) on GitHub and clone your fork. Replace `YOUR-GITHUB-USER` with your username or organization.

```sh
git clone https://github.com/YOUR-GITHUB-USER/cobalt-studio.git
cd cobalt-studio
git remote add upstream https://github.com/Amaretto-Software-Labs/cobalt-studio.git
git fetch upstream
git switch -c improve-studio upstream/main
npm ci
npx playwright install chromium
```

Install the dependencies listed in [Getting started](getting-started.md). Run Studio with `npm start` and try your change in the editor. Check a sample storyboard and run the test suite before opening your pull request:

```sh
npm run record -- --check examples/style-title.json
npm test
```

Commit your changes and push the branch to your fork with `git push -u origin improve-studio`. On GitHub, open a pull request from that branch to `Amaretto-Software-Labs/cobalt-studio:main`. Describe the change, how you tested it and what reviewers should look for in the editor or exported film.

See [CONTRIBUTORS.md](../CONTRIBUTORS.md) for the repository’s contribution instructions.

---

[All Studio docs](README.md)
