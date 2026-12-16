import importlib.util, json, pathlib, tempfile, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('activate', ROOT/'tools/activate_web.py')
activate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activate)

class ActivationTests(unittest.TestCase):
    def test_install_update_remove(self):
        with tempfile.TemporaryDirectory() as d:
            base = pathlib.Path(d)
            web = base/'web'; web.mkdir()
            index = web/'index.html'; index.write_text('<html><head><title>Jellyfin</title><script defer src="main.js"></script></head></html>')
            config = web/'config.json'; config.write_text('{"plugins":["other"],"themes":["x"]}')
            for _ in range(2):
                activate.edit(web, 'install', base/'backups', ROOT/'web'/activate.SCRIPT)
            self.assertEqual(json.loads(config.read_text())['plugins'], ['other', activate.KEY])
            self.assertEqual(index.read_text().count(activate.MARKER), 1)
            self.assertLess(index.read_text().index(activate.SCRIPT), index.read_text().index('main.js'))
            self.assertTrue((web/activate.SCRIPT).exists())
            cfg=json.loads(config.read_text()); cfg['plugins'].append('added-later'); config.write_text(json.dumps(cfg))
            activate.edit(web,'remove',base/'backups', ROOT/'web'/activate.SCRIPT)
            self.assertEqual(json.loads(config.read_text())['plugins'], ['other','added-later'])
            self.assertEqual(json.loads(config.read_text())['themes'], ['x'])
            self.assertNotIn(activate.MARKER,index.read_text())
            self.assertFalse((web/activate.SCRIPT).exists())

    def test_reject_bad_config(self):
        with tempfile.TemporaryDirectory() as d:
            base=pathlib.Path(d); web=base/'web'; web.mkdir()
            (web/'index.html').write_text('<head></head>')
            (web/'config.json').write_text('{}')
            with self.assertRaises(ValueError):
                activate.edit(web,'install',base/'backups',ROOT/'web'/activate.SCRIPT)
            self.assertFalse((web/activate.SCRIPT).exists())

if __name__ == '__main__': unittest.main()
