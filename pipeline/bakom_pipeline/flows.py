"""Prefect 3 flows + `serve()` for production (deploy/compose: `bakom-pipeline serve`).
Talks to the self-hosted Prefect server via PREFECT_API_URL / PREFECT_API_AUTH_STRING (read by Prefect)."""
from prefect import flow, serve
from prefect.client.schemas.objects import ConcurrencyLimitConfig, ConcurrencyLimitStrategy
from prefect.schedules import Cron
from prefect.types.entrypoint import EntrypointType

from . import cli
from .config import interval_min
from .score import EDITION_HOUR

TZ = "Asia/Jakarta"


def _cli(*argv: str) -> None:
    """Fails the flow run when a step failed (the step's pipeline_runs row has why)."""
    if cli.main(list(argv)) != 0:
        raise RuntimeError(f"{argv[0]}: satu atau lebih langkah gagal; lihat pipeline_runs")


@flow(name="bakom-realtime")
def realtime_flow() -> None:
    """RSS with conditional GET -> label + rescore the rolling edition when something new arrived."""
    _cli("realtime")


@flow(name="bakom-sources")
def sources_flow() -> None:
    """Google News + GDELT over the last hour -> label + rescore when something new arrived."""
    _cli("search")


@flow(name="bakom-freeze")
def freeze_flow() -> None:
    """Close today's edition at 07:00 WIB (window 07:00 -> 07:00)."""
    _cli("freeze")


@flow(name="bakom-retention")
def retention_flow() -> None:
    _cli("retention")


def schedules() -> dict[str, str]:
    """Deployment name -> cron (Asia/Jakarta). Intervals from BAKOM_RSS_INTERVAL_MIN / BAKOM_SEARCH_INTERVAL_MIN."""
    return {
        "realtime": f"*/{interval_min('BAKOM_RSS_INTERVAL_MIN', 5)} * * * *",
        "sources-15m": f"*/{interval_min('BAKOM_SEARCH_INTERVAL_MIN', 15)} * * * *",
        "daily-freeze": f"0 {EDITION_HOUR} * * *",
        "retention": "30 2 * * *",
    }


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
    crons = schedules()
    # One run at a time per deployment; a run still going when the next is due cancels the new one
    # (cli also writes only under a DB lock, so the jobs never write at the same time either).
    single = ConcurrencyLimitConfig(limit=1, collision_strategy=ConcurrencyLimitStrategy.CANCEL_NEW)
    flows = {"realtime": realtime_flow, "sources-15m": sources_flow, "daily-freeze": freeze_flow,
             "retention": retention_flow}
    serve(*(f.to_deployment(name, schedule=Cron(crons[name], timezone=TZ), entrypoint_type=module,
                            concurrency_limit=single) for name, f in flows.items()))
