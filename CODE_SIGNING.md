# Code signing policy

VEXSSH 1.3.0 for Windows is distributed as an unsigned Online Setup and an unsigned Portable executable. GitHub Releases lists the SHA-256 digest for each download in `SHA256SUMS.txt`.

If a future release is signed, its release notes will identify the publisher. The maintainer will review and approve the artifacts before publication. The Microsoft WebView2 bootstrapper included with Online Setup carries Microsoft's own signature.

- Committer, reviewer, and signing approver: [Jason Sariwating, repository maintainer](https://github.com/FishyBite).

VEXSSH connects to SSH and database endpoints selected by the operator. Host-to-host SFTP transfers pass through the computer running VEXSSH. Online Setup checks for WebView2 and invokes Microsoft’s bootstrapper if the runtime is missing. Microsoft handles the runtime download. [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement)

See [GitHub Releases](https://github.com/FishyBite/VEXSSH/releases) for Windows downloads and the checksums supplied with each release.
