import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('build', ROOT / 'scripts/build.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BuildTests(unittest.TestCase):
    def test_schema_assets_and_counts(self):
        manifest, data = module.validate(ROOT)
        self.assertEqual(manifest['stats']['stopCount'], 46)
        self.assertEqual(len(data['stops']), 46)

    def test_discovery_and_new_module_without_ui_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ('app', 'data', 'assets', 'schema'):
                shutil.copytree(ROOT / name, root / name)
            for name in ('manifest.json', 'index.html', 'catalog-entry.json'):
                shutil.copy2(ROOT / name, root / name)
            second = root / 'content/guides/another-museum-city'
            for name in ('data', 'assets', 'schema'):
                shutil.copytree(ROOT / name, second / name)
            for name in ('manifest.json', 'data/guide.json', 'assets/attribution.json'):
                data = json.loads((ROOT / name).read_text())
                data['guideId'] = 'another-museum-city'
                if name == 'manifest.json':
                    data['slug'] = 'another-museum-city'
                (second / name).write_text(json.dumps(data))
            entries = module.build(root)
            self.assertEqual({x['slug'] for x in entries}, {'another-museum-city', 'metropolitan-museum-of-art-new-york'})
            self.assertTrue((root / 'dist/content/guides/another-museum-city/data/guide.json').is_file())
            self.assertEqual(entries[0]['recommendedMinutes'], 330)

    def test_reject_paths(self):
        for path in ('../secret', '/etc/passwd', 'assets/../../secret', 'assets/%2e%2e/a'):
            with self.assertRaises(ValueError):
                module.safe_path(ROOT, path)


if __name__ == '__main__':
    unittest.main()
