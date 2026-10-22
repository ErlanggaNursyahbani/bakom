"""Prefect 3 flows + `serve()` for production (deploy/compose: `bakom-pipeline serve`).
Talks to the self-hosted Prefect server via PREFECT_API_URL / PREFECT_API_AUTH_STRING (read by Prefect)."""
from prefect import flow, serve
from prefect.schedules import Cron
from prefect.types.entrypoint import EntrypointType

from . import cli

TZ = "Asia/Jakarta"


@flow(name="bakom-pipeline")
def pipeline_flow(since: str = "24h") -> None:
    """ingest -> label -> score. Fails the flow run when any step failed (the step's pipeline_runs row has why)."""
    if cli.main(["run", "--since", since]) != 0:
        raise RuntimeError("satu atau lebih langkah pipeline gagal; lihat pipeline_runs")


@flow(name="bakom-retention")
def retention_flow() -> None:
    if cli.main(["retention"]) != 0:
        raise RuntimeError("retensi gagal; lihat pipeline_runs")


def check_api_url(url: str | None) -> None:
    """Bakom data must stay in Indonesia, so never register flows on Prefect Cloud: a developer machine's
    global Prefect profile often points at another workspace."""
    if not url:
        raise SystemExit("PREFECT_API_URL belum diset; arahkan ke Prefect server self-hosted (lihat pipeline/README.md).")
    if "api.prefect.cloud" in url:
        raise SystemExit("PREFECT_API_URL menunjuk ke Prefect Cloud; Bakom wajib memakai Prefect server self-hosted.")


def serve_all() -> None:
    from prefect.settings import get_current_settings

    api_url = get_current_settings().api.url
    check_api_url(str(api_url) if api_url else None)
    # MODULE_PATH: the package is pip-installed in the image, so a file path relative to cwd would not resolve.
    module = EntrypointType.MODULE_PATH
    serve(
        # concurrency_limit=1: a slow run is never overlapped (cli.cmd_run also takes a DB lock).
        pipeline_flow.to_deployment("hourly", schedule=Cron("5 * * * *", timezone=TZ), entrypoint_type=module,
                                    concurrency_limit=1),
        retention_flow.to_deployment("daily", schedule=Cron("30 2 * * *", timezone=TZ), entrypoint_type=module),
    )
