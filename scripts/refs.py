import json, os, re, sys

path = sys.argv[1]
s = open(path, encoding='utf-8').read()
s = re.sub(r'//.*', '', s)
refs = [r['path'] for r in json.loads(s).get('references', []) if 'apps/desktop' not in r['path'] and os.path.exists(r['path'])]
if path.endswith('client.json'):
    extra = './packages/experimental/webworker-runtime'
    if extra not in refs:
        refs.insert(refs.index('./apps/web'), extra)
print('\n'.join(refs))
