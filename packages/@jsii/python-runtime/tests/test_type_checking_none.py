"""Tests for the ``None`` shortcut in ``jsii._type_checking.check_type``."""

import typing

import pytest

import jsii._type_checking as tc


def _type_check_errors():
    """typeguard 2 raises ``TypeError``, later versions ``TypeCheckError``."""
    import typeguard

    return (TypeError, getattr(typeguard, "TypeCheckError", TypeError))


@pytest.mark.parametrize(
    "expected_type",
    [
        typing.Optional[str],
        typing.Optional[typing.Sequence[str]],
        typing.Union[str, int, None],
    ],
)
def test_none_is_accepted_without_typeguard(monkeypatch, expected_type):
    def fail():
        raise AssertionError("typeguard should not be needed")

    monkeypatch.setattr(tc, "_resolved_check", None)
    monkeypatch.setattr(tc, "_load_typeguard_check", fail)

    assert tc.check_type("value", None, expected_type) is None


@pytest.mark.parametrize("expected_type", [str, typing.Union[str, int]])
def test_none_is_still_rejected_when_not_optional(expected_type):
    with pytest.raises(_type_check_errors()):
        tc.check_type("value", None, expected_type)


def test_other_values_are_still_checked():
    with pytest.raises(_type_check_errors()):
        tc.check_type("value", 1, typing.Optional[str])
