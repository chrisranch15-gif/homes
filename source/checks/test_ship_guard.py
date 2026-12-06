"""ship.sh's stale-checkout guard (source/office/ship_guard.sh, audit A14) against throwaway git repos:
clean and current passes; a touched-but-unchanged file passes; any change fails, including a rebuilt output,
a file under marketing/, a staged rename into marketing/ and an unreadable git status; behind origin/main fails;
the session clone on a side branch fails; SHIP_ALLOW_STALE=1 passes with a warning. Usage: python3 source/checks/test_ship_guard.py"""
import os, subprocess, sys, tempfile
GUARD = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'office', 'ship_guard.sh')
fails = []

def git(cwd, *a):
    subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', *a], cwd=cwd, check=True, capture_output=True)

def guard(repo, **env):
    e = {k: v for k, v in os.environ.items() if k != 'SHIP_ALLOW_STALE'}
    e.update(env)
    return subprocess.run(['bash', GUARD, repo], capture_output=True, text=True, env=e)

def expect(name, r, ok, needle=''):
    if (r.returncode == 0) != ok or needle not in r.stdout:
        fails.append(f'{name}: exit {r.returncode}, expected {"pass" if ok else "fail"}{" with " + repr(needle) if needle else ""}\n{r.stdout}{r.stderr}')

with tempfile.TemporaryDirectory() as t:
    origin, repo, other = (os.path.join(t, n) for n in ('origin.git', 'repo', 'other'))
    git(t, 'init', '-q', '--bare', '-b', 'main', origin)
    git(t, 'clone', '-q', origin, repo)
    os.makedirs(os.path.join(repo, 'office')); os.makedirs(os.path.join(repo, 'src'))
    for p in ('office/index.html', 'src/a.js'): open(os.path.join(repo, p), 'w').write('one\n')
    git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'one'); git(repo, 'push', '-q', 'origin', 'main')
    no_session = {'SHIP_GUARD_SESSION_CLONE': os.path.join(t, 'nowhere')}

    expect('clean and current', guard(repo, **no_session), True)
    os.utime(os.path.join(repo, 'src/a.js'))   # touched, same content: still clean
    expect('touched file, same content', guard(repo, **no_session), True)
    open(os.path.join(repo, 'office/index.html'), 'w').write('rebuilt\n')   # an uncommitted output of an earlier ship
    expect('uncommitted rebuilt output', guard(repo, **no_session), False, 'office/index.html')
    git(repo, 'checkout', '-q', '--', '.')
    os.makedirs(os.path.join(repo, 'marketing/thumbs'))
    open(os.path.join(repo, 'marketing/thumbs/stray.jpg'), 'w').write('x\n')
    expect('unexpected marketing thumbnail', guard(repo, **no_session), False, 'marketing/thumbs/stray.jpg')
    os.remove(os.path.join(repo, 'marketing/thumbs/stray.jpg'))
    git(repo, 'mv', 'src/a.js', 'marketing/a.js')
    expect('staged rename into marketing/', guard(repo, **no_session), False, 'src/a.js')
    git(repo, 'reset', '-q', '--hard')
    expect('clean again', guard(repo, **no_session), True)
    gitdir = os.path.join(repo, '.git'); os.rename(os.path.join(gitdir, 'index'), os.path.join(gitdir, 'index.bak'))
    open(os.path.join(gitdir, 'index'), 'w').write('not an index')
    expect('git status fails', guard(repo, **no_session), False, 'could not read git status')
    os.remove(os.path.join(gitdir, 'index')); os.rename(os.path.join(gitdir, 'index.bak'), os.path.join(gitdir, 'index'))
    open(os.path.join(repo, 'src/a.js'), 'w').write('edited\n')
    expect('dirty tracked file', guard(repo, **no_session), False, 'src/a.js')
    git(repo, 'checkout', '-q', '--', '.')
    open(os.path.join(repo, 'src/new.js'), 'w').write('x\n')
    expect('untracked file', guard(repo, **no_session), False, 'src/new.js')
    os.remove(os.path.join(repo, 'src/new.js'))

    git(t, 'clone', '-q', origin, other)
    open(os.path.join(other, 'src/a.js'), 'w').write('two\n')
    git(other, 'commit', '-qam', 'two'); git(other, 'push', '-q', 'origin', 'main')
    expect('behind origin/main', guard(repo, **no_session), False, 'is not origin/main')
    expect('escape hatch', guard(repo, SHIP_ALLOW_STALE='1', **no_session), True, 'WARNING')
    git(repo, 'pull', '-q', 'origin', 'main')
    expect('caught up', guard(repo, **no_session), True)

    git(repo, 'checkout', '-q', '-b', 'side')
    expect('session clone on a side branch', guard(repo, SHIP_GUARD_SESSION_CLONE=repo), False, "on branch 'side'")
    git(repo, 'checkout', '-q', 'main')
    expect('session clone on main', guard(repo, SHIP_GUARD_SESSION_CLONE=repo), True)

print('FAIL: ship guard\n' + '\n'.join(fails) if fails else 'PASS: ship guard refuses dirty, behind and side-branch checkouts')
sys.exit(1 if fails else 0)
