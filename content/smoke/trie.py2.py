t = Trie()
print 'true' if t.search('') else 'false', 'true' if t.starts_with('') else 'false'
for w in ['apple', 'app', 'apply', 'bat', 'app']:
    t.insert(w)
for q in ['app', 'appl', 'apple', 'applz', 'ba', 'bat', 'cat', '']:
    print '%s: %s %s' % (q, 'true' if t.search(q) else 'false', 'true' if t.starts_with(q) else 'false')
