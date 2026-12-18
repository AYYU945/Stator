# Community Smart Pipeline Recipes

Shareable single-pass `.stator.json` recipes compatible with Stator's **Smart Pipelines** workspace.

## Included Starter Recipes

| Recipe | Target | Description |
| --- | --- | --- |
| [`github-readme-demo.stator.json`](./github-readme-demo.stator.json) | `GIF` | 720p, 15fps screen-demo GIF with Sierra2-4a dithering, 128-color palette, and metadata stripped. |
| [`web-hero-avif-pack.stator.json`](./web-hero-avif-pack.stator.json) | `AVIF` | Constrain hero artwork to 2K max, subtle contrast & sharpen polish, AVIF 72% with EXIF stripped. |

## How to Use

1. Open **Stator -> Smart Pipelines**.
2. Click **Import JSON** and select any `.stator.json` file from this folder.
3. Drop your media into Core Studio or the Shared Media Tray and run the compiled single-pass encode.

## Contributing a Recipe

1. Export your working pipeline from Stator as `<kebab-name>.stator.json`.
2. Ensure `id`, `name`, `category`, `targetFormat`, `description`, `steps`, and `createdAt` match the `SmartPipelineRecipe` schema in `src/types/pipeline.ts`.
3. Add one row to the table above and open a pull request.
