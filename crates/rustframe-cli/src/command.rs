use std::path::PathBuf;

use clap::{Args, Parser, Subcommand, ValueEnum};

#[derive(Debug, Parser)]
#[command(
    name = "rustframe",
    version,
    about = "Turn any HTML file into a real local app",
    propagate_version = true
)]
pub struct Cli {
    /// Use a project other than the nearest rustframe.json.
    #[arg(long, global = true, value_name = "PATH")]
    pub project: Option<PathBuf>,

    /// Print child-process output and diagnostic context.
    #[arg(long, short, global = true)]
    pub verbose: bool,

    #[command(subcommand)]
    pub command: Command,
}

#[derive(Debug, Subcommand)]
pub enum Command {
    /// Open an HTML file or folder as an app, after showing what it can access.
    Run(RunArgs),
    /// Make a standalone app from an HTML file or folder.
    Bundle(BundleArgs),
    /// Create an independent Vite project.
    New(NewArgs),
    /// Check the Rust and native desktop toolchain.
    Doctor(OutputArgs),
    /// Run the frontend dev server and desktop runner together.
    Dev(DevArgs),
    /// Validate the manifest, assets, schema, and generated types.
    Validate(OutputArgs),
    /// Inspect the resolved public project contract.
    Inspect(InspectArgs),
    /// Explain, diff, and enforce the effective capability policy.
    Capabilities(CapabilitiesArgs),
    /// Verify downloaded package integrity, native trust, SBOM, and provenance.
    Release(ReleaseArgs),
    /// Export a redacted support bundle for the current project.
    Diagnostics(DiagnosticsArgs),
    /// Generate deterministic database TypeScript types.
    Codegen(CodegenArgs),
    /// Build the frontend and native runner.
    Build(BuildArgs),
    /// Build a host-native installer or bundle.
    Package(PackageArgs),
    /// Manage the local SQLite database.
    Db(DbArgs),
    /// Convert a pre-v1 project to manifest schema v1.
    Migrate(MigrateArgs),
    /// Materialize the generated native runner in native/.
    Eject,

    // Pre-v1 aliases kept only so `rustframe migrate` can be adopted incrementally.
    #[command(hide = true)]
    Export,
    #[command(name = "reset-data", hide = true)]
    ResetData,
    #[command(name = "platform-check", hide = true)]
    PlatformCheck(PlatformCheckArgs),
}

#[derive(Debug, Args)]
pub struct RunArgs {
    /// An .html file, or a folder with an index.html.
    pub path: PathBuf,
    /// Print what the app can access, without opening it.
    #[arg(long)]
    pub inspect: bool,
    /// Print the inspection as JSON.
    #[arg(long, requires = "inspect")]
    pub json: bool,
    /// Skip the permission sheet. The network stays blocked unless --allow-network is given.
    #[arg(long, short)]
    pub yes: bool,
    /// Reload the app when its files change.
    #[arg(long)]
    pub watch: bool,
    /// Allow one origin, such as https://api.example.com. Needs --yes; repeatable.
    #[arg(long, value_name = "ORIGIN", requires = "yes", value_parser = crate::player::parse_origin)]
    pub allow_network: Vec<String>,
    /// Keep the app's data in this folder instead of the default one.
    #[arg(long, value_name = "DIR")]
    pub data_dir: Option<PathBuf>,
    /// Write a first-paint report to this file, then exit.
    #[arg(long, hide = true, value_name = "FILE")]
    pub probe: Option<PathBuf>,
    /// Wait until the page sets data-result on its root element instead of its first paint.
    #[arg(long, hide = true, requires = "probe")]
    pub probe_result: bool,
}

#[derive(Debug, Args)]
pub struct BundleArgs {
    /// An .html file, or a folder with an index.html.
    pub path: PathBuf,
    /// Folder that receives the app.
    #[arg(long, value_name = "DIR", default_value = "dist")]
    pub out: PathBuf,
    /// Square PNG (512 px) or SVG icon. Used on macOS.
    #[arg(long, value_name = "FILE")]
    pub icon: Option<PathBuf>,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, ValueEnum)]
pub enum Template {
    #[default]
    VanillaTs,
    VanillaJs,
    ReactTs,
    VueTs,
    SvelteTs,
}

impl Template {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::VanillaTs => "vanilla-ts",
            Self::VanillaJs => "vanilla-js",
            Self::ReactTs => "react-ts",
            Self::VueTs => "vue-ts",
            Self::SvelteTs => "svelte-ts",
        }
    }

    pub fn uses_typescript(self) -> bool {
        !matches!(self, Self::VanillaJs)
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, ValueEnum)]
pub enum PackageManager {
    #[default]
    Npm,
    Pnpm,
    Yarn,
    Bun,
}

impl PackageManager {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Npm => "npm",
            Self::Pnpm => "pnpm",
            Self::Yarn => "yarn",
            Self::Bun => "bun",
        }
    }
}

#[derive(Debug, Args)]
pub struct NewArgs {
    pub name: String,

    #[arg(long, value_enum)]
    pub template: Option<Template>,

    #[arg(long, value_enum)]
    pub package_manager: Option<PackageManager>,

    /// Install frontend dependencies after scaffolding.
    #[arg(long)]
    pub install: bool,
}

#[derive(Debug, Args)]
pub struct DevArgs {
    /// Override frontend.devUrl for this run.
    #[arg(long, value_name = "URL")]
    pub dev_url: Option<String>,

    /// Open the primary WebView inspector after the development window starts.
    #[arg(long)]
    pub open_devtools: bool,
}

#[derive(Debug, Args)]
pub struct OutputArgs {
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct InspectArgs {
    /// Emit the stable machine-readable report.
    #[arg(long)]
    pub json: bool,

    /// Inspect local ownership, remote dependencies, data portability, and packaging policy.
    #[arg(long)]
    pub local_first: bool,

    /// Write the selected JSON report to a file as well as standard output.
    #[arg(long, value_name = "PATH", requires = "json")]
    pub output: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct CapabilitiesArgs {
    #[command(subcommand)]
    pub command: CapabilitiesCommand,
}

#[derive(Debug, Subcommand)]
pub enum CapabilitiesCommand {
    /// Explain the effective policy for every declared window and machine scope.
    Explain(OutputArgs),
    /// Compare two manifests or policy snapshots.
    Diff {
        old: PathBuf,
        new: PathBuf,
        #[arg(long)]
        json: bool,
    },
    /// Compare the current project with a reviewed baseline.
    Check {
        /// Fail when the current policy expands beyond the baseline.
        #[arg(long)]
        deny_expansion: bool,
        /// Baseline path, relative to the project when not absolute.
        #[arg(long, default_value = ".rustframe/capabilities-baseline.json")]
        baseline: PathBuf,
        /// Replace the baseline with the current normalized policy.
        #[arg(long, conflicts_with = "deny_expansion")]
        write_baseline: bool,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Debug, Args)]
pub struct ReleaseArgs {
    #[command(subcommand)]
    pub command: ReleaseCommand,
}

#[derive(Debug, Subcommand)]
pub enum ReleaseCommand {
    /// Verify one downloaded artifact against sibling release metadata.
    Verify(ReleaseVerifyArgs),
}

#[derive(Debug, Args)]
pub struct ReleaseVerifyArgs {
    pub artifact: PathBuf,

    /// Package manifest; inferred from the artifact directory when omitted.
    #[arg(long, value_name = "PATH")]
    pub manifest: Option<PathBuf>,

    /// End-user release index; inferred from the artifact directory when omitted.
    #[arg(long, value_name = "PATH")]
    pub index: Option<PathBuf>,

    /// SHA256SUMS path; inferred from the artifact directory when omitted.
    #[arg(long, value_name = "PATH")]
    pub checksums: Option<PathBuf>,

    /// SPDX JSON SBOM; inferred from package or release metadata when omitted.
    #[arg(long, value_name = "PATH")]
    pub sbom: Option<PathBuf>,

    /// Require a non-empty SPDX JSON SBOM.
    #[arg(long)]
    pub require_sbom: bool,

    /// Verify a GitHub artifact attestation with `gh`.
    #[arg(long, value_name = "OWNER/REPO")]
    pub repository: Option<String>,

    /// Require GitHub provenance verification.
    #[arg(long, requires = "repository")]
    pub require_provenance: bool,

    /// Permit an unsigned native package only for explicit local testing.
    #[arg(long)]
    pub allow_unsigned_local: bool,

    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct DiagnosticsArgs {
    #[command(subcommand)]
    pub command: DiagnosticsCommand,
}

#[derive(Debug, Subcommand)]
pub enum DiagnosticsCommand {
    /// Write host, validation, ownership, policy, and recent audit evidence as JSON.
    Export {
        /// Output JSON path; defaults under target/rustframe/diagnostics/.
        #[arg(value_name = "DESTINATION")]
        destination: Option<PathBuf>,
    },
}

#[derive(Debug, Args)]
pub struct CodegenArgs {
    /// Check committed output without modifying it.
    #[arg(long)]
    pub check: bool,
}

#[derive(Debug, Args)]
pub struct BuildArgs {
    /// Compile an optimized native runner.
    #[arg(long, default_value_t = true)]
    pub release: bool,
}

#[derive(Debug, Args)]
pub struct PackageArgs {
    #[arg(long)]
    pub verify: bool,

    /// Limit packaging to one or more host-compatible formats.
    #[arg(long = "format", value_enum)]
    pub formats: Vec<PackageFormat>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum PackageFormat {
    App,
    Dmg,
    Nsis,
    Msi,
    #[value(name = "appimage", alias = "app-image")]
    AppImage,
    Deb,
}

impl PackageFormat {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::App => "app",
            Self::Dmg => "dmg",
            Self::Nsis => "nsis",
            Self::Msi => "msi",
            Self::AppImage => "appimage",
            Self::Deb => "deb",
        }
    }
}

#[derive(Debug, Args)]
pub struct DbArgs {
    #[command(subcommand)]
    pub command: DbCommand,
}

#[derive(Debug, Subcommand)]
pub enum DbCommand {
    Reset,
    Backup {
        destination: Option<PathBuf>,
    },
    Restore {
        source: PathBuf,
    },
    /// Export a consistent database snapshot with a checksummed manifest.
    Export {
        destination: Option<PathBuf>,
        #[arg(long, value_enum, default_value_t = DatabaseExportFormat::Json)]
        format: DatabaseExportFormat,
        #[arg(long, default_value_t = 500, value_parser = clap::value_parser!(u32).range(1..=10_000))]
        batch_size: u32,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum DatabaseExportFormat {
    Json,
    Jsonl,
    Csv,
}

impl DatabaseExportFormat {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Json => "json",
            Self::Jsonl => "jsonl",
            Self::Csv => "csv",
        }
    }
}

#[derive(Debug, Args)]
pub struct MigrateArgs {
    /// Report changes without writing files.
    #[arg(long)]
    pub dry_run: bool,
}

#[derive(Debug, Args)]
pub struct PlatformCheckArgs {
    #[arg(long = "target")]
    pub targets: Vec<String>,
}
