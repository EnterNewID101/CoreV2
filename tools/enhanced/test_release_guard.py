"""Static guardrail for the original release workflow. No build or publish is performed."""
import pathlib
import unittest

WORKFLOW = pathlib.Path(__file__).resolve().parents[2] / ".github/workflows/build.yml"

GATE = "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')"
GROUP = "${{ github.event_name == 'pull_request' && format('pr-{0}', github.ref) || (github.ref == 'refs/heads/main' && 'release' || format('test-{0}', github.ref)) }}"


def publish_allowed(event, ref):
    # An independent truth-table representation of the required policy.
    return ref == "refs/heads/main" and event in {"push", "workflow_dispatch"}


def group(event, ref):
    if event == "pull_request":
        return f"pr-{ref}"
    return "release" if ref == "refs/heads/main" else f"test-{ref}"


class ReleasePolicy(unittest.TestCase):
    def test_main_only_publish_step(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        section = text.split("- name: Publish release", 1)[1]
        self.assertIn("if: " + GATE, section)
        self.assertEqual(text.count("gh release create"), 1)
        self.assertEqual(text.count("gh release upload"), 1)

    def test_checkout_does_not_persist_credentials(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        section = text.split("uses: actions/checkout@v4", 1)[1].split("- uses:", 1)[0]
        self.assertIn("submodules: true", section)
        self.assertIn("persist-credentials: false", section)

    def test_release_concurrency_isolated(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("group: " + GROUP, text)
        self.assertEqual(group("push", "refs/heads/main"), "release")
        self.assertNotEqual(group("workflow_dispatch", "refs/heads/feature/example"), "release")
        self.assertNotEqual(group("pull_request", "refs/pull/123/merge"), "release")

    def test_publish_policy_matrix(self):
        cases = [
            ("push", "refs/heads/main", True),
            ("workflow_dispatch", "refs/heads/main", True),
            ("workflow_dispatch", "refs/heads/feature/example", False),
            ("workflow_dispatch", "refs/tags/test", False),
            ("push", "refs/heads/feature/example", False),
            ("pull_request", "refs/pull/123/merge", False),
            ("pull_request", "refs/heads/main", False),
            ("schedule", "refs/heads/main", False),
        ]
        for event, ref, expected in cases:
            with self.subTest(event=event, ref=ref):
                self.assertEqual(publish_allowed(event, ref), expected)


if __name__ == "__main__":
    unittest.main()
