"""End-to-end merge simulations against a disposable Git repository."""
import os
import tempfile
import unittest
from pathlib import Path

from analyse_conflits import analyse, git, merge, report, tetes_inchangees


class ConflictCheckTest(unittest.TestCase):
    def test_individual_conflict_and_pair_warning(self):
        previous = Path.cwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                git("init", "-q")
                git("config", "user.name", "test")
                git("config", "user.email", "test@localhost")

                def revision(parent, filename, content):
                    if parent:
                        git("checkout", "-q", "--detach", parent)
                    Path(filename).write_text(content)
                    git("add", filename)
                    git("commit", "-qm", content)
                    return git("rev-parse", "HEAD")

                root = revision(None, "base.md", "initial")
                base = revision(root, "base.md", "main")
                heads = {1: revision(root, "base.md", "PR1"),
                         2: revision(root, "pair.css", "a"),
                         3: revision(root, "pair.css", "b"),
                         4: revision(root, "other.ts", "independent")}
                rows, blocked = analyse(base, heads)
                self.assertEqual(blocked, {1})
                self.assertEqual(rows[2], [("#2 × #3", ["pair.css"])])
                self.assertEqual(rows[2], rows[3])
                self.assertEqual(rows[4], [])
                self.assertEqual(report(1, base, heads, rows, blocked)[0], "failure")
                state, title, summary = report(2, base, heads, rows, blocked)
                self.assertEqual(state, "success")
                self.assertIn("avertissement", title)
                for value in (base, heads[2], "pair.css", "Solution proposée"):
                    self.assertIn(value, summary)
                advanced = git("commit-tree", merge(base, heads[2])[0], "-p", base, "-p", heads[2], "-m", "merge")
                self.assertIn(3, analyse(advanced, {3: heads[3]})[1])
                with self.assertRaises(RuntimeError):
                    merge(base, "unknown-commit")
            finally:
                os.chdir(previous)

    def test_head_replaced_while_reading_is_left_out(self):
        heads = {1: "a" * 40, 2: "b" * 40, 3: "c" * 40}
        gardees, remplacees = tetes_inchangees(heads, {1: "a" * 40, 2: "d" * 40, 3: "c" * 40})
        self.assertEqual(gardees, {1: "a" * 40, 3: "c" * 40})
        self.assertEqual(remplacees, {2: "b" * 40})


if __name__ == "__main__":
    unittest.main()
