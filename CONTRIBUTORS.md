# Contributing to Cobalt Studio

Contributions to the public editor come through a **fork and pull request**. Use a public fork for editor changes and keep company storyboards, recordings and digital twins in your private repository. [Private project setup](README.md#keep-your-scripts-and-digital-twin-private)

1. [Fork Cobalt Studio](https://github.com/Amaretto-Software-Labs/walkthrough-studio/fork) into your GitHub account or organization.
2. Clone your fork and create a branch from upstream main. Replace `YOUR-ACCOUNT` with the owner of your public fork.

   ```sh
   git clone https://github.com/YOUR-ACCOUNT/walkthrough-studio.git
   cd walkthrough-studio
   git remote add upstream https://github.com/Amaretto-Software-Labs/walkthrough-studio.git
   git fetch upstream
   git switch -c improve-studio upstream/main
   ```

3. Install Node.js 26, FFmpeg and ffprobe. Run the editor locally, make the change, and test the affected workflow.

   ```sh
   npm ci
   npx playwright install chromium
   npm start
   ```

4. Run `npm test`. Commit the change and push your branch to your fork with `git push -u origin improve-studio`.
5. Open a pull request from your fork’s branch to `Amaretto-Software-Labs/walkthrough-studio:main`. Describe what changed and how you tested it. For a visible editor change, a screenshot or short synthetic recording helps reviewers reproduce it.

Studio’s license and third-party notices are in the repository. [Studio license](LICENSE) · [Third-party notices](licenses/) · [Studio documentation](https://studio.cobaltcode.ai/docs/)
