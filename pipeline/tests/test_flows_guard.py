import pytest

from bakom_pipeline.flows import check_api_url


def test_refuses_prefect_cloud():
    with pytest.raises(SystemExit, match="Prefect Cloud"):
        check_api_url("https://api.prefect.cloud/api/accounts/a/workspaces/b")


def test_refuses_missing_url():
    with pytest.raises(SystemExit, match="belum diset"):
        check_api_url(None)


def test_accepts_self_hosted():
    check_api_url("http://127.0.0.1:4200/api")
