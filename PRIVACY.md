# Stator Privacy Policy

**Last updated: January 2, 2027**

This policy applies to Stator, the open-source media workstation maintained by [AYYU945](https://github.com/AYYU945), including Stator Desktop for Windows (including the WinGet distribution), macOS and Linux, the Web Studio/PWA, and the optional Stator Agent Companion (CLI and MCP server).

## Media and permissions

Stator is designed to process media on your own device. It does not require an account, operate a cloud media-processing or storage service, sell personal information, or send advertising or analytics telemetry to the maintainer.

Stator accesses files and folders you select, drop or paste, including images, video, audio, GIFs, PDFs, subtitles, project files and their metadata (such as filenames, EXIF, location tags, timestamps and device information where present). Depending on the tools you choose, it reads, converts, edits, compresses, analyzes or exports this information locally. This includes extracting frames to PNG, producing multi-resolution ZIP exports (1080p, 720p and 480p), merging clips, replacing or extracting audio, generating previews, and adding captions, annotations or signatures. The contents may contain personal information about you or other people.

The voice recorder requests microphone access when you start recording. The screen recorder requests screen-sharing permission and may request audio or microphone access if selected and supported by your runtime. These recordings are processed locally. You can stop recording and revoke device permissions through your browser or operating system settings. Stator does not automatically upload recordings, selected media, generated files or their metadata to a server.

## Local storage and retention

* **History and projects:** In normal mode, Stator uses local browser or desktop WebView storage (IndexedDB and localStorage) to remember conversion history (including filenames, sizes, timestamps and cached output blobs), project metadata and snapshots, preferences, presets, Brand Kit and pipelines. The v2.1.1 history cache is limited to 50 entries and 250 MB of output blobs. Small source assets may also be cached (default per-file threshold 35 MB, configurable from 5 to 60 MB, with a 200 MB total asset cache). Older cached blobs may be evicted to stay within limits. Projects and preferences can persist until deleted. The web/PWA additionally caches static application files and codecs for offline use.
* **Desktop processing and outputs:** Native FFmpeg can use temporary local files for transcoding; the app attempts to clean up its temporary work directories after jobs. Explicit exports (including ZIPs, recordings and handoff results) are written to the files or folders you choose and remain there until you remove them. A crash or interrupted process may leave temporary files.
* **Optional Agent Companion:** When you use the CLI/MCP integration, local session heartbeat and activity records can include the process ID, client name/version, tool names, timestamps, duration, status, workspace and input/output/preview paths, tool arguments, metrics and errors. The activity log is maintained locally under the Stator agent state directory (on Windows, normally `%LOCALAPPDATA%\Stator\agent`; it can be overridden with `STATOR_AGENT_STATE_DIR`). It is periodically trimmed to the newest 500 records when it exceeds its cleanup threshold. Session files are normally removed on clean exit. A desktop handoff can also save an image path, workspace, instruction, result note and output path to local `.stator/handoff/` JSON files. These records support the local Agents Control Center and workflow coordination; they are not remote analytics. They may persist after the job ends.

## Your choices

You can delete individual conversion history entries and saved projects, clear history, or use **Wipe All Local Data** in History or Settings to clear Stator's IndexedDB and localStorage data. **Ephemeral Privacy Mode** avoids writing projects, history and cached source/output media to those stores while enabled. It does not delete prior files automatically or prevent explicit exports, native temporary processing, or separate Agent Companion records. To remove those records, close the relevant Stator and agent processes and delete the unwanted files in your export folders, the local agent state directory and workspace handoff folder. Browser or WebView site-data controls can also clear local site storage and cached application assets.

Image metadata stripping is enabled by default where supported and can be changed in Settings. Use the EXIF & Privacy tools to inspect and remove metadata before sharing; verify the result for your particular file and format. Local storage relies on your device's access controls and storage protections; Stator does not promise independent encryption of every local file. Keep your device secure and avoid importing or sharing sensitive material if your device is shared or untrusted.

## Network access and third parties

Normal media-processing workflows are local. When the Web Studio is hosted online, the browser requests its static app files and codecs from that host; the hosting provider may receive ordinary connection information such as IP addresses and request headers. No user media is uploaded by these requests.

Desktop's manual update check and update installation contact GitHub Releases to retrieve release metadata and signed installer artifacts. GitHub may receive ordinary connection information during those requests. Installing through WinGet, downloading the app, visiting external links, or deliberately submitting issues or support requests also involves the respective services and their own privacy policies. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) and [Microsoft's privacy statement](https://privacy.microsoft.com/privacystatement).

If you explicitly copy, export, or provide an agent brief, media, or tool result to another software product, AI assistant, cloud-synced folder, or external service, its handling of that information is governed by that product's policies and your settings. Stator's optional MCP integration returns data to the client you connect; an external AI client may transmit information according to its own configuration. Stator itself does not send media to an AI service.

## Contact and changes

Stator is maintained by [AYYU945](https://github.com/AYYU945). For privacy questions or requests, contact the maintainer through the [Stator issue tracker](https://github.com/AYYU945/Stator/issues). Do not include private media, secrets or personal files in public issues. Report sensitive security issues privately using the [repository's security advisory process](https://github.com/AYYU945/Stator/security/advisories).

This policy may be updated when Stator's features or data practices change. The current policy is maintained in the [public Stator repository](https://github.com/AYYU945/Stator).
