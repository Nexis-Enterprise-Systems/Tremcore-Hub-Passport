#!/usr/bin/env python3
"""Generates the static website pages in web/public from the copy below.
Run:  python3 web/tools/build-site.py     (the generated pages are committed, so Railway needs no build step)
Placeholders in [SQUARE BRACKETS] must be replaced before launch (see docs/DECISIONS.md)."""
import os, datetime
OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
YEAR = datetime.date.today().year   # site.js keeps the footer year right after this
PHONE, EMAIL, HOURS, CO = '', 'info@tremcore.co.uk', '', '17507064'
# No postal address is shown anywhere (the old one was a personal address). Add a business address here later if one is wanted.
ADDR = ''
# Phone and opening hours are left out of the pages until they are filled in above (no placeholder text on the live site).
PHONE_P = f'<p>{PHONE}</p>' if PHONE else ''
OR_CALL = f'{OR_CALL}' if PHONE else ''
PHONE_DT = f'<div><dt>Phone</dt><dd>{PHONE}</dd></div>' if PHONE else ''
HOURS_DT = f'<div><dt>Opening hours</dt><dd>{HOURS}</dd></div>' if HOURS else ''
ARROW = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
PLAY = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z" fill="currentColor"/></svg>'
LOCK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="#d4af55" stroke-width="1.4"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="#d4af55" stroke-width="1.4"/></svg>'
# 3D gold icons, rendered in Blender (web/public/img/ico). Decorative: the words beside them say what they mean.
def ico(n, cls=''): return f'<img class="ico3d{" " + cls if cls else ""}" src="/img/ico/{n}.webp" width="192" height="192" alt="" loading="lazy">'
NAV = [('/', 'Home'), ('/passport/', 'The passport'), ('/what-you-get/', 'What you get'), ('/how-it-works/', 'How it works'), ('/managed/', 'Tremcore Managed'), ('/landlords/', 'Landlord hub'), ('/contact/', 'Contact')]

# The passport is not open to the public yet (Nov 2026): every "Sign up" button becomes "Register your interest", which opens the interest-list form.
# When the passport goes live, set PASSPORT_OPEN = True and rebuild: the buttons go back to the real sign-up.
PASSPORT_OPEN = False
SIGNUP_HREF = '/app/?signup=1' if PASSPORT_OPEN else '/register/'
SIGNUP_LABEL = 'Sign up' if PASSPORT_OPEN else 'Register your interest'
SIGNUP = f'<a class="btn solid" href="{SIGNUP_HREF}">{SIGNUP_LABEL}</a>'

# The 3D phone: a rendered phone picture with the app screen fitted onto it (styles in site.css, .p3d). Used on the home and passport pages.
PHONE3D = '''<div class="p3d" role="img" aria-label="Tremcore app home screen showing core compliance at 89%, quick access to tasks and emergency information, and the Toolbox Talks and Staff Clock In / Out add-ons"><img class="appphone" src="/img/phone-3d.webp" width="981" height="1900" alt=""><div class="p3d-stage" aria-hidden="true"><div class="p3d-scr"><img class="p3d-page" src="/img/phone-home-2.webp" width="587" height="2112" alt=""><img class="p3d-nav" src="/img/phone-menu.webp" width="587" height="100" alt=""><i class="p3d-cam"></i><i class="p3d-shine"></i></div></div></div>'''

def ask_menu(cls=''):
    # "Ask us a question" drop-down: pick a subject and the contact form opens with it already chosen.
    return ('<details class="askdd %s"><summary class="btn ghost btn-ghost">Ask us a question <span class="car" aria-hidden="true">&#9662;</span></summary>'
            '<ul class="askmenu"><li><a href="/contact/?topic=multisite">Free multi-site hub</a></li><li><a href="/contact/?topic=managed">Tremcore Managed</a></li><li><a href="/contact/?topic=landlord">Landlord hub</a></li>'
            '<li><a href="/contact/?topic=other">Other</a></li></ul></details>') % cls

SITE = 'https://www.tremcore.co.uk'
MAPPED = []   # the pages Google is told about (sitemap.xml); pages marked noindex are left out

def page(path, title, desc, body, current, noindex=False, extra_css=''):
    nav = ''.join('<a href="%s"%s>%s</a>' % (h, ' aria-current="page"' if h == current else '', l) for h, l in NAV)
    foot = ''.join('<a href="%s">%s</a>' % (h, l) for h, l in NAV)
    css = f'<link rel="stylesheet" href="/{extra_css}">' if extra_css else ''
    html = f'''<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#000000">{'<meta name="robots" content="noindex">' if noindex else ''}
<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}"><meta property="og:type" content="website"><meta property="og:site_name" content="Tremcore"><meta property="og:url" content="{SITE}{path}"><meta property="og:image" content="{SITE}/img/share-1.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Tremcore: commercial property compliance at your fingertips"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/img/favicon.png"><link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="preload" href="/fonts/tcserif-700.ttf" as="font" type="font/ttf" crossorigin><link rel="preload" href="/fonts/tcsans-400.ttf" as="font" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/site.css">{css}<link rel="stylesheet" href="/gold.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
  <nav class="main" id="nav" aria-label="Main">{nav}</nav>
  <div class="hdr-actions"><a class="btn ghost" href="/app/?login=1">Login</a><a class="btn solid" href="{SIGNUP_HREF}">{SIGNUP_LABEL}</a><button class="btn ghost menu" type="button" aria-expanded="false" aria-controls="nav">Menu</button></div>
</div></header>
<div class="masthead"><a href="/" aria-label="Tremcore Ltd home"><img class="mast-logo" src="/img/logo-3d.webp" alt="Tremcore Ltd" width="1000" height="766" fetchpriority="high"><i class="mast-sheen" aria-hidden="true"></i></a><p class="slogan gt">The smarter way to stay compliant</p></div>
<div class="skyline" aria-hidden="true"><picture><source media="(max-width:700px)" srcset="/img/skyline-3d-m.webp" width="1500" height="254"><img src="/img/skyline-3d.webp" width="2600" height="220" alt=""></picture></div>
<main id="main">
{body}
</main>
<div class="rule"></div>
<footer><div class="wrap fcenter">
  <a href="/" aria-label="Tremcore Ltd home"><img class="foot-logo" src="/img/logo-3d.webp" alt="Tremcore Ltd" width="1000" height="766" loading="lazy"></a>
  <p class="f-slogan gt">The smarter way to stay compliant</p>
  <p class="f-sub">Compliance passports for commercial premises.</p>
  <div class="f-rule"></div>
  <nav class="f-nav" aria-label="Footer">{foot}<a href="/app/?login=1">Login</a></nav>
  <a class="f-mail" href="mailto:{EMAIL}">{EMAIL}</a>
  <p class="legal">&copy; <span id="yr">{YEAR}</span> Tremcore Ltd &middot; Company number {CO}</p>
  <p class="legal f-legal"><a href="/privacy/">Privacy notice</a><a href="/terms/">Terms</a></p>
</div></footer>
<script src="/site.js"></script>
</body>
</html>
'''
    d = os.path.join(OUT, path.strip('/'))
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w').write(html)
    if not noindex and path != '/404/': MAPPED.append(path)

def cta(h, p):
    head = f'<h2 class="h2">{h}</h2><p>{p}</p>' if h else ''
    return f'<section class="sec alt"><div class="wrap cta">{head}<div class="row">{SIGNUP}{ask_menu("cband")}{OR_CALL}</div></div></section>'

ITEMS = [('g','Fire risk assessment','Mar 2027','In date'),('a','Fire alarm service and test','in 12 days','Due in 12d'),('r','Portable appliance testing','4 days ago','Overdue 4d'),('m','Kitchen extract cleaning','Not entered','No date'),('g','Legionella risk assessment','Jan 2027','In date'),('g','Emergency lighting test','Feb 2027','In date')]
items = ''.join(f'<li{" class=fade" if i==5 else ""}><span class="dot {c}"></span><span>{t}</span><span class="lab">{l}</span></li>' for i,(c,t,d,l) in enumerate(ITEMS))
# The rolling Core Compliance bar: the app's own core checks, word for word (core_checks in migrations 0012 and 0026). Keep in step with them.
CORE = [('flame', 'Fire Risk Assessment'), ('bell-ring', 'Fire Alarm Testing &amp; Maintenance'), ('fire-extinguisher', 'Fire Extinguisher Maintenance'), ('lightbulb', 'Emergency Light Testing'), ('zap', 'Electrical Installation Condition Reporting (EICR)'), ('plug', 'PAT Testing'), ('file-search', 'Asbestos Management Survey / Register'), ('droplets', 'Legionella (water) Risk Management'), ('heater', 'Gas Safety Inspection &amp; Maintenance'), ('snowflake', 'F-Gas'), ('hard-hat', 'Employers&rsquo; Liability Insurance'), ('users', 'Public Liability Insurance'), ('building', 'Business Insurance (buildings and contents)')]
core_li = ''.join(f'<li><img src="/img/ico/{i}.webp" width="192" height="192" alt="">{t}</li>' for i, t in CORE)
CORE_BAR = f'<div class="corebar"><h2 class="core-h"><span>Core Compliance</span></h2><div class="core-track" tabindex="0" aria-label="The core compliance checks in the app"><div class="core-run"><ul>{core_li}</ul><ul aria-hidden="true">{core_li}</ul></div></div></div>'
home = '''<div class="hm"><!-- HERO -->
  <div class="hero">
    <div class="wrap hero-grid">
      <div>
        <h1>Commercial property compliance at your fingertips</h1>
        <p class="lead">Tremcore provides every commercial property with its own compliance passport, giving you a clear overview of each site&rsquo;s compliance status.</p>
        @@CORE@@
      </div>

      <div class="hero-right">
      <div class="pricecard">
        <p class="pc-kick">Compliance Passport</p>
        <div class="pc-main"><span class="pc-num" data-price="l1.m0">&pound;14.99</span><span class="pc-per">per month</span></div>
        <p class="pc-line">Your first site, with a head-office user and one manager.</p>
        <div class="pc-multi"><b>More than one site?</b> <a href="/multi-site/">See the free multi-site hub</a></div>
        <p class="pc-small">Pay yearly and save 15%.</p>
        <div class="pc-ctas">
          <a href="/register/" class="btn btn-primary">Register your interest</a>
          <a href="#passport-video" class="btn btn-ghost">@@PLAY@@ Watch the video</a>
        </div>
      </div>
      <div class="phone-wrap">
        @@PHONE@@
      </div>
      <div class="hero-video"><p class="explore">Explore the app</p><div class="vidwrap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/red-lion-poster.webp" width="1080" height="1920" aria-label="Tremcore Compliance Passport film, about 1 minute 45 seconds"><source src="/media/red-lion-film-2.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></div>
      </div>
    </div>

    <div class="wrap addons" id="add-ons">
      <div class="head center-head">
        <p class="kicker">Add-ons</p>
        <h2>More add-ons = better value with Tremcore.</h2>
        <p>Choose from our range of additional add-ons, available individually or at reduced monthly rates when you already have a Tremcore app subscription.</p>
      </div>
      <div class="grid g2">
        <article class="addon">
          <div class="addon-top">@@ICO:message-circle-more lg@@<div><h3>Toolbox Talks</h3><p class="addon-sub">Short, ready-to-deliver safety briefings for your team, written for UK workplaces.</p></div></div>
          <ul class="ticks">
            <li>A library of 30 talks across Health &amp; Safety, Fire Safety, Wellbeing, Workplace Responsibilities and industry-specific topics</li>
            <li>Each talk shows its running time, typically 6 to 15 minutes</li>
            <li>Record who delivered it and who attended, so you have a dated record</li>
            <li>Generate talks for your own business, site and tasks in seconds, included in the price. Keep up to 10 of your own</li>
          </ul>
          <div class="pricing">
            <div class="p-col best"><span class="badge">With the Tremcore app</span><div class="p-app"><span data-price="x.toolbox_talks">£2.99</span><span> pcm</span></div><small class="per">per site</small><small class="save">Save £2 a month</small></div>
            <div class="p-col"><small>On its own</small><div class="p-std"><span data-price="x.toolbox_talks+200">£4.99</span><span> pcm</span></div><small class="per">per site</small></div>
          </div>
          <a href="/register/" class="btn btn-primary full">Register your interest</a>
        </article>
        <article class="addon">
          <div class="addon-top">@@ICO:clock-3 lg@@<div><h3>Staff Clock In / Out</h3><p class="addon-sub">Know who is on site at any moment, which matters for fire roll calls and payroll.</p></div></div>
          <ul class="ticks">
            <li>A printable A4 QR code for your entrance. Staff scan it, tap their name, then clock in or out</li>
            <li>Live attendance log showing who is on site right now</li>
            <li>Shift rota, plus a staff hours report showing early and late times</li>
            <li>A daily record you can check against timesheets</li>
          </ul>
          <div class="pricing">
            <div class="p-col best"><span class="badge">With the Tremcore app</span><div class="p-app"><span data-price="x.staff_signin">£5.99</span><span> pcm</span></div><small class="per">per site</small><small class="save">Save £2 a month</small></div>
            <div class="p-col"><small>On its own</small><div class="p-std"><span data-price="x.staff_signin+200">£7.99</span><span> pcm</span></div><small class="per">per site</small></div>
          </div>
          <a href="/register/" class="btn btn-primary full">Register your interest</a>
        </article>
      </div>
      <div class="both"><div><strong>Unlock both add-ons</strong><span>Toolbox Talks and Staff Clock In / Out, with the Tremcore app</span></div><div class="both-price"><b data-price="both">£7.99</b><span>per site, per month</span></div></div>
    </div>

    <div class="wrap features">
      <div class="grid g3">
        <div class="card">@@ICO:gauge@@<h3>A clear picture at a glance</h3><p>Colour-coded statuses make it easy to see what&rsquo;s up to date, what&rsquo;s due soon and what requires attention.</p></div>
        <div class="card">@@ICO:file-question-mark@@<h3>Honest about gaps</h3><p>Missing certificates and dates are shown plainly, never hidden.</p></div>
        <div class="card">@@ICO:monitor-smartphone@@<h3>Phone, tablet or desktop</h3><p>Check any site from wherever you are.</p></div>
      </div>
    </div>
  </div>

  <!-- PASSPORT -->
  <section>
    <div class="wrap premwrap">
      <div class="head">
        <p class="say">The Tremcore passport brings it all together in one place.</p>
        <h2>Your premises, in your hands</h2>
        <p>Each site gets its own passport: every record and every renewal, kept together.</p>
      </div>
      <img class="prem dnut" src="/img/doughnut-3d.webp" width="1320" height="1120" loading="lazy" alt="A 3D compliance score ring in green, amber and red, reading 93%">
    </div>
  </section>

  <!-- INSIDE THE APP -->
  <section class="alt">
    <div class="wrap">
      <div class="head">
        <p class="kicker">Inside the app</p>
        <h2>There's a lot more behind the passport</h2>
        <p>Built for people who look after commercial premises, whether that's one site or a whole estate.</p>
      </div>
      <div class="grid g3 five">
        <div class="card">@@ICO:building-2@@<h3>Your whole estate</h3><p>Every site's status side by side.</p></div>
        <div class="card">@@ICO:flag@@<h3>What matters most</h3><p>Clearly labelled priorities, so you know where to start.</p></div>
        <div class="card">@@ICO:bell-ring@@<h3>Reminders</h3><p>Timely alerts before renewals fall due.</p></div>
        <div class="card">@@ICO:lock-keyhole@@<h3>Protected records</h3><p>Private by default, with control over who sees what.</p></div>
        <div class="card">@@ICO:sliders-horizontal@@<h3>Tailored checks</h3><p>Add custom checks that suit your premises.</p></div>
      </div>
    </div>
  </section>

  <!-- WARNING -->
  <div class="wrap warn-wrap">
    <div class="alarm">
      <div class="al-bar"></div>
      <div class="al-body">
        <p class="al-kick"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg> Don't get caught out</p>
        <h2 class="al-h">If the worst happens, your insurer will want proof. <span>Make sure you can give it.</span></h2>
        <p class="al-p">An expired certificate or a missing record is all it takes to put a claim in doubt. Tremcore helps you keep your business’s compliance up to date and on file, so your paperwork stands up when it matters most.</p>
        <ul class="risks">
          <li><b>✕</b>A claim put in doubt</li>
          <li><b>✕</b>Enforcement notices and fines</li>
          <li><b>✕</b>Premises closed until it's put right</li>
        </ul>
      </div>
    </div>
  </div>

  <!-- THE SHIELD: silent loop, straight after the warning -->
  <section class="shield" id="protect">
    <div class="wrap shieldwrap">
      <div class="shield-txt">
        <h2>Protect your business today!</h2>
        <p>Know what&rsquo;s due, keep the proof, and be ready when someone asks.</p>
        <a href="/register/" class="btn btn-primary">Register your interest</a>
      </div>
      <div class="shield-pic">
        <video class="loop" muted loop playsinline preload="none" poster="/media/img/dome-poster.webp" width="1080" height="1350" aria-label="The Red Lion pub safe under a glass dome. Letters reading expired certificate, missed renewal, failed inspection and claim refused hit the glass and burst into gold sparks."><source src="/media/dome-shield.mp4" type="video/mp4"></video>
        <button type="button" class="loop-btn" hidden>Pause</button>
      </div>
    </div>
  </section>

  <!-- WHO WE ARE -->
  <section class="alt" id="who-we-are">
    <div class="wrap who">
      <p class="kicker">Who we are</p>
      <h2>A local company, here in Medway.</h2>
      <p>Tremcore is run by Lee Tremain. We work with the pubs, cafes, shops and other businesses on our local high streets, and most of them have the same problem: certificates in a drawer, dates in someone&rsquo;s head, and a scramble when an inspector or insurer asks.</p>
      <p>So we built one place to keep it all, in plain English, that works on the phone in your pocket. If you have a question, you get a person, not a call centre.</p>
      <p class="who-sign">Lee Tremain<span>Director, Tremcore Ltd</span></p>
    </div>
  </section>

  @@QUOTES@@
  <!-- CTA -->
  <section>
    <div class="wrap">
      <div class="cta">
        <h2>Ready to get your premises in order?</h2>
        <p>Be first to hear when the Compliance Passport opens. It only takes a minute.</p>
        <div class="ctas">
          <a href="/register/" class="btn btn-primary">Register your interest</a>
          @@ASKUP@@
        </div>
      </div>
    </div>
  </section></div>'''

CAT_ICO = {'Fire safety': 'flame', 'Electrical': 'zap', 'Water hygiene': 'droplets', 'Building and services': 'building', 'Tailored to your premises': 'pencil-ruler', 'Your records, kept private.': 'shield-check', 'Private document storage': 'folder-lock', 'Changes tracked': 'history'}
def cat(t, p, lis):
    ul = '<ul>' + ''.join(f'<li>{x}</li>' for x in lis) + '</ul>' if lis else ''
    return f'<div class="tile">{ico(CAT_ICO[t])}<h3 class="h3">{t}</h3><p>{p}</p>{ul}</div>'
passport = f'''<section class="sec alt"><div class="wrap"><div class="center-head"><div class="eyebrow">See it in action</div><h1 class="h2">Everything in one place, made simple.</h1><p class="lead">A close look at how your score works, how to upload a certificate, and what happens when something falls due.</p></div><div class="vidwrap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/passport-poster.webp" width="1080" height="1920" aria-label="A close look at how the passport works, about 1 minute"><source src="/media/passport-film-2.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></div></section>
<section class="sec"><div class="wrap"><div class="eyebrow">What it covers</div><h2 class="h2">Everything your property needs to stay safe and compliant.</h2><p class="lead">Each property&rsquo;s passport brings together the relevant safety checks and requirements in one place. You can also add your own checks to cover any specific needs or requirements unique to your premises.</p>
<div class="grid3">''' + cat('Fire safety','Assessments, alarms, lighting and equipment.',['Fire risk assessments','Fire alarm servicing','Emergency lighting']) + cat('Electrical','Installation and equipment testing.',['Installation condition reports','Portable appliance testing']) + cat('Water hygiene','Keeping water systems safe.',['Legionella risk assessments','Temperature monitoring']) + cat('Building and services','The wider fabric and plant.',['Asbestos management','Gas and heating','Air conditioning']) + cat('Tailored to your premises','Add your own checks and requirements to cover anything specific to your property or business, from kitchen extract cleaning to specialist equipment inspections.',[]).replace('class="tile"','class="tile wide"',1) + f'''</div>
<p class="small" style="margin-top:28px;max-width:70ch">These are examples. Which checks apply, and how often, depends on the premises, the equipment, current legislation and guidance, and your risk assessment. Nothing here is legal advice.</p></div></section>
<section class="sec alt"><div class="wrap"><div class="grid2" style="align-items:center"><div><div class="eyebrow">Traffic lights</div><h2 class="h2">See where you stand in a second</h2><p class="lead">Every check is assigned a due date and colour-coded status, making it easy to see what&rsquo;s up to date and what needs attention. Where a date hasn&rsquo;t been recorded, this is clearly highlighted rather than being shown as compliant.</p>
<div class="lights"><div><span class="dot g"></span><span><b>In date.</b> More than 30 days to go.</span></div><div><span class="dot a"></span><span><b>Due soon.</b> Due within 30 days.</span></div><div><span class="dot r"></span><span><b>Overdue.</b> Past the due date.</span></div><div><span class="dot m"></span><span><b>No date.</b> No due date has been recorded.</span></div></div></div>
<div class="card"><div class="bar" aria-hidden="true"></div><div style="margin-top:20px"><b>Your score, across every site</b><p style="color:var(--mute);margin:6px 0 14px">We&rsquo;ll show you how your own properties would look.</p>{SIGNUP}</div></div></div></div></section>
<section class="sec alt"><div class="wrap"><div class="eyebrow">Privacy and control</div><h2 class="h2">Your records stay yours</h2><div class="grid3">''' + ''.join(f'<div class="tile">{ico(CAT_ICO[a])}<h3 class="h3">{a}</h3><p>{b}</p></div>' for a,b in [('Your records, kept private.','Each company has access only to its own properties, information and records, ensuring your business data remains separate and confidential.'),('Private document storage','Certificates, documents and uploaded photos are stored securely.'),('Changes tracked','Changes to your compliance records are recorded, giving you a clear history of updates and activity.')]) + '</div></div></section>' + """<section class="sec"><div class="wrap center-head"><div class="eyebrow">On your phone</div><h2 class="h2">Your whole passport in your pocket</h2><p class="lead">Your score, your checks and your tasks, wherever you are.</p>@@PHONE@@</div></section>""" + cta('Ready to see your own sites&rsquo; compliance score?','Register your interest, it only takes a minute.')

def faq(q, a): return f'<details><summary><span>{q}</span><span class="plus" aria-hidden="true">+</span></summary><p>{a}</p></details>'
rows = ''.join(f'<div class="drow"><span class="dot {c}"></span><span>{t}</span><span class="lab">{l}</span></div>' for c,t,l in [('g','Fire risk assessment','In date'),('a','Fire alarm service and test','Due in 12d'),('r','Portable appliance testing','Overdue 4d'),('m','Kitchen extract cleaning','No date'),('g','Legionella risk assessment','In date')])
demo = f'''<div class="demo-head"><div><div class="eyebrow">See it in action</div><h2 class="h2">A 20-second taste</h2></div><button class="btn ghost" id="d-pop" type="button">Pop out</button></div>
<div class="demo" id="demo-player"><div class="popbar"><span class="eyebrow" style="margin:0">Walkthrough</span><button class="btn ghost" id="d-close" type="button">Close</button></div>
<div class="screen"><div class="top"><img src="/img/logo-mark.png" alt="" width="44" height="30"><span class="badge">Sample property</span></div>
<div class="scene on"><div style="display:flex;gap:22px;align-items:center;flex-wrap:wrap"><div class="donut" id="d-donut"><div class="in"><b><span id="d-pct" style="font-size:inherit;color:inherit;text-transform:none;letter-spacing:0">80</span>%</b><span>compliant</span></div></div><div style="flex:1;min-width:220px">{rows}</div></div></div>
<div class="scene"><div class="up"><div style="font-weight:700;margin-bottom:10px">Your Compliance Passport</div><div class="drow"><span>Fire alarm service and test</span><span class="lab"><span class="pill a" id="u-pill">Due in 12d</span></span></div>
<div class="box hid" id="u-file"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3" fill="none" stroke="#d4af55" stroke-width="1.4" stroke-linejoin="round"/></svg><span>fire-alarm-certificate.pdf</span></div>
<div class="drow hid" id="u-date"><span>New due date</span><span class="lab" id="u-datetxt"></span></div><div class="done hid" id="u-done">Saved to your passport</div></div></div>
<div class="scene"><div class="note" id="n-card"><div class="nh"><img src="/img/logo-mark.png" alt="" width="32" height="22"><span>Tremcore</span><span style="margin-left:auto">now</span></div><b>Reminder: Fire extinguisher service is due in 30 days</b><span style="color:var(--mute);font-size:14px">Book your inspection and upload the new certificate when you have it.</span></div></div>
<div class="scene"><div class="end"><img src="/img/logo-mark.png" alt="" width="84" height="58"><div class="h3">There is more to see</div><p style="color:var(--mute)">Book a walkthrough and we will show you the rest.</p></div></div>
<div class="poster" hidden><img src="/img/logo-mark.png" alt="" width="84" height="58"><div class="eyebrow" style="margin:0">Compliance Passport</div><button class="play" type="button" aria-label="Play the demo"><svg width="26" height="26" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z" fill="#16110a"/></svg></button><div class="small">20 seconds. No sound.</div></div></div>
<div class="cap2" id="d-cap" aria-live="polite"><b>Your dashboard</b><span>Every property in one traffic-light view.</span></div>
<div class="ctl"><button class="btn solid" id="d-toggle" type="button">{PLAY}<span>Play</span></button><div class="prog" id="d-prog" role="progressbar" aria-label="Demo progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="d-bar"></i></div><span class="small mono" id="d-time">0:00 / 0:20</span></div>
<div class="chap" role="group" aria-label="Jump to a part of the demo"><button type="button" aria-pressed="true">Dashboard</button><button type="button" aria-pressed="false">Certificate</button><button type="button" aria-pressed="false">Reminders</button><button type="button" aria-pressed="false">More</button></div>
<p class="small" style="margin:16px 0 0">A short animated preview with sample data. There is a lot more behind it, and training videos are on the way.</p></div>'''
SHOW_MANAGED = False   # Managed Service is not offered on the public website for now (8 Nov 2026). Set True to bring the card, postcode check and form option back.
managed_html = '''<article class="plan-card" id="managed"><div class="eyebrow">The Compliance Passport</div><h3 class="h3" style="font-size:36px">Managed Service</h3><p style="color:var(--mute)">We look after it for you. Tremcore keeps your records and renewals up to date, and you simply see where you stand.</p>
<ul><li>Everything in Self-Managed, view-only for you</li><li>Tremcore maintains your dates, certificates and renewals</li><li>Reminders that tell you we are arranging it</li><li>A Call Tremcore button whenever you need help</li></ul>
<div class="quote"><b>Available near Medway.</b> We only offer the Managed Service within 30 miles of Medway, so we can be on site when needed.
<form class="row" id="area-check" novalidate style="margin-top:16px;align-items:flex-end"><div style="flex:1;min-width:180px"><label class="lbl" for="area-pc">Your premises postcode</label><input class="fld" id="area-pc" name="postcode" type="text" autocomplete="postal-code" inputmode="text" maxlength="9" placeholder="e.g. ME4 4TL"></div><button class="btn ghost" id="area-go" type="submit">Check my postcode</button></form>
<div id="area-out" role="status" style="margin-top:12px"></div>
<div class="row" style="margin-top:16px"><a class="btn solid" id="area-ask" hidden href="/contact/?package=2">Ask about Managed Service</a></div></div></article>
'''
row_open = '<div class="plan-row">' if SHOW_MANAGED else ''
row_close = '</div>' if SHOW_MANAGED else ''
what = f'''<section class="sec"><div class="wrap"><div class="center-head"><div class="eyebrow">What you get</div></div>
<section class="tcp" aria-label="Our prices">
  <div class="tcp-grid">
    <div class="tcp-card tcp-feature">
      <span class="tcp-tag">Core product</span>
      <div class="tcp-name">The Compliance Passport</div>
      <div class="tcp-price"><b data-price="l1.m0">£14.99</b><span>per month</span></div>
      <p class="tcp-desc">Every certificate in one place, automatic renewal reminders and your compliance at a glance.</p>
    </div>
    <div class="tcp-card">
      <div class="tcp-name">Toolbox Talks</div>
      <div class="tcp-price"><b data-price="x.toolbox_talks">£2.99</b><span>per site, per month with the Tremcore app</span></div>
      <p class="tcp-desc">30 ready-to-deliver safety talks, with attendance records. Generate your own talks too, included in the price.</p>
      <div class="tcp-note"><span data-price="x.toolbox_talks+200">£4.99</span> per site, per month on its own</div>
    </div>
    <div class="tcp-card">
      <div class="tcp-name">Staff Clock In / Out</div>
      <div class="tcp-price"><b data-price="x.staff_signin">£5.99</b><span>per site, per month with the Tremcore app</span></div>
      <p class="tcp-desc">QR clock-in, a live log of who's on site, shift rota and staff hours report.</p>
      <div class="tcp-note"><span data-price="x.staff_signin+200">£7.99</span> per site, per month on its own</div>
    </div>
    <div class="both"><div><strong>Unlock both add-ons</strong><span>Toolbox Talks and Staff Clock In / Out, with the Tremcore app</span></div><div class="both-price"><b data-price="both">£7.99</b><span>per site, per month</span></div></div>
  </div>
</section>
<div class="center-head"><h1 class="h2">One passport, tailored to your business.</h1><p class="lead"><span data-price="l1.m0">&pound;14.99</span> a month for your first site and <span data-price="l1.m1">&pound;7.99</span> a month for each extra site. Pay yearly and save 15%.</p></div>
{row_open}<article class="plan-card"><div class="eyebrow">The Compliance Passport</div><h3 class="h3" style="font-size:36px">Self-Managed</h3><p style="color:var(--mute)">For businesses that want to keep their own records and arrange their own inspections.</p>
<ul><li>Your own digital compliance passport</li><li>Traffic-light view of every property</li><li>Reminders before anything lapses</li><li>Upload and keep your certificates safe</li><li>Add your own checks for your premises</li></ul>
<div class="quote"><b><span data-price="l1.m0">&pound;14.99</span> per month</b> for your first site.<div class="row" style="margin-top:16px">{SIGNUP}<a class="btn ghost" href="#demo">{PLAY} Watch the video</a><a class="btn ghost" href="/contact/?package=1">Ask a question</a></div></div></article>
{managed_html if SHOW_MANAGED else ""}{row_close}<div class="mlines" id="more-ways"><a class="mline" href="/multi-site/"><div><b>Got more than one site?</b><span>See them all from one screen, at no extra charge.</span></div>{ARROW}</a><a class="mline" href="/managed/"><div><b>Rather we looked after it for you?</b><span>Tremcore Managed keeps your records up to date.</span></div>{ARROW}</a><a class="mline" href="/landlords/"><div><b>Let premises to other businesses?</b><span>See how every tenant is doing in a landlord hub.</span></div>{ARROW}</a></div><div id="demo" class="demo-video"><div class="center-head"><div class="eyebrow">See it in action</div><h2 class="h2">Open the box. See what&rsquo;s inside.</h2></div><div class="vidwrap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/unboxing-poster.webp" width="1080" height="1920" aria-label="What you get: everything in your compliance passport rises out of a black and gold box and becomes the app, about 50 seconds"><source src="/media/unboxing-film-2.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></div></div></section>''' + cta('','')
how = f'''<section class="sec"><div class="wrap"><div class="eyebrow">How it works</div><h1 class="h2">Simple to start. Easy to live with.</h1>
<ol class="steps"><li>{ico("n1", "no3d")}<h2 class="h3">Get started</h2><p>Create your account and add your first site. It&rsquo;s quick and easy, and only takes a few minutes to get started.</p></li><li>{ico("n2", "no3d")}<h2 class="h3">Add your records</h2><p>Upload certificates, enter due dates and add the checks specific to your premises. Each site has its own passport, ready on your mobile or desktop.</p></li><li>{ico("n3", "no3d")}<h2 class="h3">Stay on top of it</h2><p>Keep your records up to date and keep your property safe.</p></li></ol>
<div id="guide" class="demo-video"><div class="center-head"><div class="eyebrow">How to use the app</div><h2 class="h2">Everything you need to know, in two minutes.</h2><p class="lead">From your first look at your score to your team clocking in, step by step.</p></div><div class="vidwrap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/guide-poster.webp" width="1080" height="1920" aria-label="How to use the app: a step by step guide to your score, adding a certificate, reminders, tasks, emergency information and the add-ons, about two minutes"><source src="/media/guide-film-2.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></div></div></section>
<section class="sec alt" id="faq"><div class="wrap"><div class="eyebrow">Questions</div><h2 class="h2">Before you ask</h2><p class="lead">Something not covered here? Get in touch and we will answer it.</p><div class="faq">''' + ''.join(faq(q,a) for q,a in [
('Is every check on the list a legal requirement?','No. The list shows common checks for commercial premises. What applies to your property, and how often, depends on the premises, the equipment, current legislation and guidance, and your risk assessment. If you are unsure, ask us.'),
('Can I keep using my own contractors?','Yes. You stay in control. You choose your own contractors and record the results in your passport.'),
('What happens if a date or certificate is missing?','The check shows as &ldquo;No date&rdquo; instead of green, and it counts as not compliant in your percentage. Nothing is hidden to make a site look better than it is.'),
('Can I manage more than one property?','Yes. Several sites can sit under one company, and each property keeps its own passport and records.'),
('Does it work on a phone?','Yes. It is designed to work on phones, tablets and computers.'),
('Can I see it before I decide?','Yes. <a href="#guide">Watch the two-minute guide</a> on this page to see how everything works, step by step. If you have a question first, ask us.'),
('How much does it cost?','<span data-price="l1.m0">&pound;14.99</span> a month for your first site, which includes a head-office user and one manager, and <span data-price="l1.m1">&pound;7.99</span> a month for each extra site, which includes one more user. Pay yearly and save 15%. No VAT is added to these prices.'),
('Am I tied into a long contract?','No. You can pay monthly and cancel at any time with one month&rsquo;s notice. If you pay for a year upfront you can still cancel whenever you like. You keep using it until the end of the year you have paid for, and that payment is not refunded.'),
('Can I cancel an add-on on its own?','Yes, at any time. It stays on until the end of the month or year you have paid for, then stops. Your passport carries on as normal.'),
('Who can see my records?','Only the people you give a sign-in to. If you keep your own records, Tremcore cannot open them. We see only your site&rsquo;s name, address and overall score, plus your account and payment details. It works a little differently with <a href="/managed/#faq">Tremcore Managed</a> and if you <a href="/landlords/#faq">joined through your landlord</a>.'),
('What happens to my records if I leave?','They belong to you. Ask us for a copy before your notice ends and we will send one free of charge. After that they are permanently deleted.'),
('How do I pay?','By card through Stripe, our secure payment provider. It is then taken automatically each month or year, and we never see or store your card number.'),
('What happens if a payment does not go through?','We tell you straight away in the app and by email. You have 7 days to put it right before your account is paused. Nothing is deleted, and it opens again as soon as you have paid.'),
('Does my team need the app to clock in?','No. They scan the QR code at your entrance with their phone&rsquo;s camera and tap their name. There is nothing to download and no password.'),
('Do you carry out the inspections?','No. The passport keeps track of what is due and holds the proof. You choose who does the work.')]) + '</div></div></section>' + cta('Have a question we haven&rsquo;t answered?','Send us a message and we will get back to you.')
contact = f'''<section class="sec"><div class="wrap contact"><div><div class="eyebrow">Contact us</div><h1 class="h2">Get in touch</h1><p class="lead">For further information about our packages or to discuss the options available, please get in touch. We&rsquo;d be happy to answer any questions and help you find the package best suited to your property.</p>
<dl class="cd">{PHONE_DT}<div><dt>Email</dt><dd><a href="mailto:{EMAIL}">{EMAIL}</a></dd></div>{HOURS_DT}</dl></div>
<form class="f card" id="enquiry" method="post" action="/api/enquiry"><div class="two"><div><label class="lbl" for="f-name">Your name</label><input class="fld" id="f-name" name="name" type="text" autocomplete="name" required maxlength="120"></div><div><label class="lbl" for="f-company">Company</label><input class="fld" id="f-company" name="company" type="text" autocomplete="organization" maxlength="160"></div></div>
<div class="two"><div><label class="lbl" for="f-email">Email</label><input class="fld" id="f-email" name="email" type="email" autocomplete="email" required maxlength="200"></div><div><label class="lbl" for="f-phone">Phone</label><input class="fld" id="f-phone" name="phone" type="tel" autocomplete="tel" maxlength="40"></div></div>
<div class="two"><div><label class="lbl" for="f-sites">Number of properties</label><select class="fld" id="f-sites" name="sites"><option value="1">1</option><option value="2-5">2 to 5</option><option value="6-20">6 to 20</option><option value="20+">More than 20</option></select></div><div><label class="lbl" for="f-topic">Subject</label><select class="fld" id="f-topic" name="topic"><option value="">Not sure yet</option><option value="multisite">Free multi-site hub</option><option value="managed">Tremcore Managed</option><option value="landlord">Landlord hub</option><option value="other">Other</option></select></div></div>
<div><label class="lbl" for="f-msg">Enquiry</label><textarea class="fld" id="f-msg" name="message" rows="4" maxlength="2000"></textarea></div>
<div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>
<button class="btn solid" id="f-go" type="submit">Send to Tremcore</button><div id="f-out" role="status"></div>
<p class="small" style="margin:0">We only use your details to reply to this enquiry.</p></form></div></section>'''


register = f'''<section class="sec"><div class="wrap contact"><div><div class="eyebrow">Coming soon</div><h1 class="h2">Register your interest</h1><p class="lead">The Self-Managed Compliance Passport is opening soon. Tell us about your business and we will email you the moment you can sign up. There is no payment now and no obligation.</p>
<dl class="cd"><div><dt>Email</dt><dd><a href="mailto:{EMAIL}">{EMAIL}</a></dd></div></dl></div>
<form class="f card" id="interest" method="post" action="/api/interest"><div class="two"><div><label class="lbl" for="r-name">Your name</label><input class="fld" id="r-name" name="name" type="text" autocomplete="name" required maxlength="120"></div><div><label class="lbl" for="r-email">Email address</label><input class="fld" id="r-email" name="email" type="email" autocomplete="email" required maxlength="200"></div></div>
<div><label class="lbl" for="r-biz">Business name</label><input class="fld" id="r-biz" name="business_name" type="text" autocomplete="organization" required maxlength="160"></div>
<div><label class="lbl" for="r-addr">Business address</label><textarea class="fld" id="r-addr" name="business_address" rows="3" autocomplete="street-address" required maxlength="400"></textarea></div>
<div><label class="lbl" for="r-sites">Number of sites</label><input class="fld" id="r-sites" name="sites" type="number" min="1" max="100" step="1" value="1" inputmode="numeric" required></div>
<div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>
<label class="chk"><input id="r-consent" name="consent" type="checkbox" required> <span>Yes, email me when the Compliance Passport opens. I can ask to be taken off the list at any time. <a href="/privacy/">Privacy notice</a>.</span></label>
<button class="btn solid" id="r-go" type="submit">Register my interest</button><div id="r-out" role="status"></div>
<p class="small" style="margin:0">We only use these details to tell you when the passport opens and to answer your questions.</p></form></div></section>'''

DRAFT = f'<div class="quote" role="note">This notice is in effect for everyone using the Compliance Passport now. A small number of clauses &ndash; in particular the limitation of liability and the data processing agreement &ndash; are standard wording pending a full solicitor review, and may be refined as that completes; we will tell you of any material change. Questions any time: {EMAIL}.</div>'
privacy = f'''<section class="sec"><div class="wrap narrow"><div class="eyebrow">Privacy notice</div><h1 class="h2">How Tremcore uses your information</h1>{DRAFT}
<h3>Who we are</h3><p>Tremcore Ltd, company number {CO}. Questions about your information: {EMAIL}. Our registration with the Information Commissioner's Office (ICO) is in progress; the registration reference will be added here once it is issued.</p>
<h3>Two roles: your data and our own</h3>
<p><b>Your records are yours.</b> The compliance records, dates, notes, certificates, photographs, site details and the names of your own colleagues that you put into the passport belong to your company. For that information your company is the <i>controller</i> and Tremcore is your <i>processor</i>: we only handle it to run the service for you, on your instructions, as set out in our <a href="/terms/">Terms</a> and the data processing terms within them.</p>
<p>For our own account, billing and sales information (who you are, how to contact you, what you pay) Tremcore is the controller.</p>
<h3>What we collect</h3><p>If you register your interest, we keep your name, email address, business name, business address and number of sites, and the date you agreed to be emailed, so that we can tell you when the passport opens. You can ask us to remove you at any time. When you enquire or create an account: your name, work email, phone number (if you give one), business name and the names and addresses of your sites. When you use the passport: the records, certificates and photographs you add, a record of changes made to them, and basic security information such as sign-in times. When you pay: payment details are collected and held by our payment provider, not by us.</p>
<h3>Why we use it</h3><p>To run your account and passport (to carry out our contract with you), to send reminders and service messages, to take payment and keep financial records (to meet our legal obligations), to protect the service (our legitimate interest in keeping it secure and fair), and to answer your enquiries.</p>
<h3>We do not share or sell your data</h3><p>We do not sell your data, use it for advertising, or show it to other customers. Each company can only see its own records; this is enforced by the database itself. The one exception is a business that joined through its landlord&rsquo;s invitation: that landlord can see whether the checks they chose are in date and when they are due, but not certificates, notes, tasks or staff details, and the invitation says so before you join. If you keep your own records (Self-Managed), Tremcore staff cannot open them: we see only each site&rsquo;s name, address and overall score, plus your account, contact and payment details. If Tremcore manages a site for you (Tremcore Managed), our staff can see and update that site&rsquo;s records so we can do the work. We only use a small number of service providers, strictly to run the service, under written contracts: hosting and database (Supabase), web hosting (Railway), email delivery (Resend) and payments (Stripe). Certificates and insurance documents you upload are read by Anthropic's Claude AI model, run through Amazon Web Services' European region (Stockholm): a copy is sent only to read the dates and numbers on it, so we can suggest them to you; it is not used to train any AI model and is not kept by Amazon beyond processing that request; nothing is saved in your passport until you check and confirm it. If you use the Generate button in Toolbox Talks, the words you type about the talk are sent to the same AI model, in the same way, to write the draft; please do not type anyone&rsquo;s personal details there. Where a provider is outside the UK we rely on approved transfer safeguards, such as the UK's International Data Transfer Addendum.</p>
<h3>How long we keep it</h3><p>While your account is open we keep your records. If you cancel, you can use the service until your notice ends; after that you can no longer sign in and your records, documents and photographs are permanently deleted shortly afterwards (within 14 days), except copies in secure backups, which expire in line with our hosting providers' own backup cycle. Billing records are kept for 6 years because the law requires it. Enquiries that do not become customers are deleted after 12 months.</p>
<h3>Getting a copy of your data</h3><p>Before your notice ends you can ask us for a copy of your records in a common format, free of charge. This is not yet an automatic download in the app: email us and we will put it together for you.</p>
<h3>Security</h3><p>Records are held in private storage. Access is checked by the database for every request, head-office users must use 2FA, and changes to records are logged.</p>
<h3>Your rights</h3><p>You can ask to see, correct or delete your information, restrict or object to how we use it, or ask for it to be moved, by contacting {EMAIL}. If your records are about people at your company or sites, we will pass requests about them to you as the controller. You can also complain to the Information Commissioner&rsquo;s Office (ico.org.uk).</p>
</div></section>'''
terms = f'''<section class="sec"><div class="wrap narrow"><div class="eyebrow">Terms of use</div><h1 class="h2">Terms for the Self-Managed Compliance Passport</h1>{DRAFT}
<p class="small">These terms are for businesses. By creating an account you confirm you are signing up for a business and that you are allowed to bind it to these terms. There are separate terms for <a href="/terms/managed/">Tremcore Managed</a> and for <a href="/terms/landlords/">landlord hubs</a>.</p>
<h3>1. What the service is</h3><p>The Compliance Passport is a record-keeping tool. It helps you store certificates, track due dates and receive reminders. It does not carry out inspections, and nothing in it is legal, health and safety or fire-safety advice.</p>
<h3>2. Your responsibilities</h3><p>You are responsible for deciding which checks apply to your premises, arranging them, keeping your records accurate and up to date, and for the compliance of your premises. The checks and labels shown are examples and must be confirmed for your own premises and risk assessment. Reminders are a help, not a guarantee: please do not rely on them alone.</p>
<h3>3. Your account</h3><p>Keep your sign-in details and your authenticator app secure. 2FA is required for head-office users. Tell us straight away if you think someone else has access. You are responsible for what people you add to your account do with it.</p>
<h3>4. Signing up</h3><p>There is no free trial. You sign up and pay, and your account opens as soon as the payment is confirmed. We do not store your card details: payments are handled by our payment provider.</p>
<h3>5. Price and payment</h3><p>The price is <span data-price="l1.m0">&pound;14.99</span> a month for your first location and <span data-price="l1.m1">&pound;7.99</span> a month for each extra location. These prices do not include VAT: Tremcore is not currently VAT registered, so no VAT is added. If that changes, we will tell you before VAT is added to your price. If you choose to pay yearly you get 15% off, paid in advance. You choose monthly or yearly when you sign up. Payments are taken automatically by our payment provider on the same date each month (or year). Your first site includes a head-office user and one manager; each extra site includes one more user. Your subscription continues until you cancel. We will give you at least 30 days&rsquo; written notice before any price rise.</p>
<p><b>If you joined through your landlord&rsquo;s invitation:</b> the price is the one shown on your invitation, or nothing if your landlord is paying. Your landlord can see whether the checks they chose are in date and when they are due, and nothing else. If your landlord stops paying for you, your passport stays open for 30 days at no charge, and you can then carry on at the monthly price agreed with your landlord.</p>
<h3>6. If a payment fails</h3><p>We will tell the head-office user in the app and by email. If the payment is not made within 7 days, your account will be put on stop: nobody at your company will be able to open or see anything until the payment is made. Your data is not deleted just because of a failed payment, and the account opens again as soon as you pay what is owed. We have not yet fixed a time limit for closing an account that stays unpaid indefinitely; if we do, we will update this notice first.</p>
<h3>7. Cancelling</h3><p><b>Monthly plans:</b> you can cancel at any time by giving us one month&rsquo;s notice, using the Cancel button in the app or by writing to us. You keep full access and pay as normal until the notice ends.</p><p><b>Yearly plans (paid in advance):</b> you can cancel at any time. The amount you have paid for the year is non-refundable, and you keep access until the end of the year you paid for (or the end of one month&rsquo;s notice if later).</p>
<p><b>Add-ons (Toolbox Talks and Staff Clock In / Out):</b> there is no minimum term. They renew each month, or each year if you paid for a year, until you cancel. You can cancel an add-on at any time, and it stays on until the end of the month or year you have paid for, then stops. Payments already made are not refunded. Email us before it renews to cancel.</p>
<p><b>Bought in the phone app:</b> if you paid through Apple or Google, they take your payments and you cancel in your phone&rsquo;s subscription settings, at least 24 hours before it renews. You keep access until the end of the period you have paid for. Their refund rules apply.</p>
<p><b>When the notice ends:</b> you will no longer be able to sign in, and your records, documents and photographs will be permanently deleted shortly afterwards. Please save anything you need before then; ask us if you would like a copy of your data. Nothing is kept for any other use.</p>
<h3>8. Your data is your data</h3><p>All the records, documents and photographs you put in the passport belong to you. We use them only to provide the service to you. We do not sell them, share them with other customers or use them for marketing. Our service providers only handle them to run the service, under contract. How we handle personal data is set out in our <a href="/privacy/">Privacy notice</a>.</p>
<h3>9. Data protection</h3><p>For personal data in your records you are the controller and we are your processor. We will: only use it on your instructions; keep it confidential and secure; only use approved sub-processors and tell you if they change; help you respond to people exercising their rights; tell you without undue delay if we find a personal data breach; delete it when the service ends (see 7); and let you check we are doing this. The detail is in a separate data processing agreement, available on request, which is being finalised with legal advice.</p>
<h3>10. Acceptable use</h3><p>Do not misuse the service, try to access other companies&rsquo; information, or upload unlawful or harmful material. We may suspend an account that does.</p>
<h3>11. Availability</h3><p>We work to keep the service running but cannot promise it will always be available or error-free. We will tell you in advance where we can about planned downtime.</p>
<h3>12. Our liability</h3><p>To the fullest extent the law allows, our total liability to you arising from these terms or the service is limited to the amount you paid us in the 12 months before the claim arose. We do not exclude or limit our liability for death or personal injury caused by our negligence, for fraud, or for anything else the law does not allow us to limit.</p>
<h3>13. Changes and law</h3><p>We may update these terms and will tell you in advance of any material change. These terms are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction over any dispute arising from them.</p>
</div></section>'''


# Customer testimonials, on the home page. ONLY genuine words from a real customer who has said we may use them: (words, name, business). The section stays hidden while this is empty.
TESTIMONIALS = []
quotes_html = '' if not TESTIMONIALS else '<section id="testimonials"><div class="wrap"><div class="head center-head"><p class="kicker">In their words</p><h2>What our customers say</h2></div><div class="grid g3">' + ''.join(f'<figure class="card quote-card"><blockquote>&ldquo;{w}&rdquo;</blockquote><figcaption><b>{n}</b><span>{b}</span></figcaption></figure>' for w, n, b in TESTIMONIALS) + '</div></div></section>'
def qs(items): return '<section class="sec alt" id="faq"><div class="wrap"><div class="center-head"><div class="eyebrow">Questions</div><h2 class="h2">Before you ask</h2></div><div class="faq pg-faq">' + ''.join(faq(q, a) for q, a in items) + '</div></div></section>'
def ask(h, topic, label): return f'<section class="sec"><div class="wrap cta"><h2 class="h2">{h}</h2><div class="row" style="margin-top:24px"><a class="btn solid" href="/contact/?topic={topic}">{label}</a></div></div></section>'
def step3(items): return '<ol class="steps pg-gap">' + ''.join(f'<li>{ico("n%d" % (i + 1), "no3d")}<h3 class="h3">{t}</h3><p>{p}</p></li>' for i, (t, p) in enumerate(items)) + '</ol>'
# One subject, one page: everything about Tremcore Managed is here and nowhere else (2 Jan 2027).
managed_page = f'''<section class="sec"><div class="wrap"><div class="center-head"><div class="eyebrow">Tremcore Managed</div><h1 class="h2">We look after it. You see where you stand.</h1><p class="lead">The same compliance passport, with Tremcore keeping the records up to date for you.</p><p class="lim">Limited area at the moment: within 30 miles of Medway</p></div>
<div id="film" class="films2 pg-gap"><figure><figcaption class="h3">A year, looked after</figcaption><div class="vidwrap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/managed-year-poster.webp" width="1080" height="1920" aria-label="A year with Tremcore Managed: each check comes up in its month, and we keep the records up to date, about one minute"><source src="/media/managed-year-film.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></figure><figure><figcaption class="h3">Leave it with us</figcaption><div class="vidwrap"><video controls preload="metadata" playsinline poster="/media/img/managed-plan-poster.webp" width="1080" height="1920" aria-label="Leave it with us: your paperwork put in one place, then your building opened up and its floor plan drawn, with the fire panel, gas, water and electrics marked, just over one minute"><source src="/media/managed-plan-film.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></figure></div></div></section>
<section class="sec alt" id="how"><div class="wrap"><div class="center-head"><div class="eyebrow">How it works</div><h2 class="h2">You run your building. We look after the records.</h2></div>
''' + step3([('We set it up', 'We visit, agree which checks belong in your passport, and add your certificates and dates.'), ('We keep it up to date', 'We watch your due dates, start each renewal with you in good time, and file the new certificate.'), ('You see it any time', 'Open your passport whenever you like, see your score, and download any certificate or a full report.')]) + f'''</div></section>
<section class="sec" id="included"><div class="wrap"><div class="center-head"><div class="eyebrow">What&rsquo;s included</div><h2 class="h2">Everything in the passport, and more.</h2></div>
<div class="grid3 pg-gap">
<div class="tile"><h3 class="h3">Your floor plan, drawn</h3><p>Where to turn off the gas, water and electric, with a QR code for visitors.</p></div>
<div class="tile"><h3 class="h3">Both add-ons</h3><p>Toolbox Talks and Staff Clock In / Out, at no extra charge.</p></div>
<div class="tile"><h3 class="h3">One price, agreed first</h3><p>One monthly price for each building, agreed with you before you start.</p></div>
</div></div></section>
''' + qs([
('Where do you offer it?', 'Within 30 miles of Medway at the moment, so that we can visit when we need to.'),
('What does it cost?', 'We agree one monthly price for each building with you before you start. The cost of inspections, servicing and repairs by contractors is separate.'),
('How do I pay?', 'Monthly, by card or Direct Debit, through Stripe, our secure payment provider.'),
('Who is responsible for the safety of my building?', 'You are. We keep the records and chase the dates, but you stay responsible for the safety of your premises.'),
('Who can see my records?', 'The people you give a sign-in to, and our staff, for the sites we manage, so that they can do the work.'),
('Can I cancel?', 'Yes. There is no minimum term. Either of us can end it with one month&rsquo;s written notice. The full detail is in the <a href="/terms/managed/">Tremcore Managed terms</a>.')]) + ask('Want us to look after yours?', 'managed', 'Ask about Tremcore Managed')
# Everything about the landlord hub is here. Wording must match what the database allows a landlord to see (migration 0056).
landlord_page = f'''<section class="sec"><div class="wrap"><div class="center-head"><div class="eyebrow">Landlord hub</div><h1 class="h2">Every tenant&rsquo;s compliance, on one screen.</h1><p class="lead">If you let premises to other businesses, see which checks are in date at each one, and what needs attention first.</p></div>
<div id="film" class="vidwrap pg-gap"><video id="passport-video" controls preload="metadata" playsinline poster="/media/img/landlord-poster.webp" width="1080" height="1920" aria-label="The landlord hub: one score for every site, choosing your checks, inviting a tenant and seeing their score, about one minute"><source src="/media/landlord-film-2.mp4" type="video/mp4">Your browser can&rsquo;t play this video.</video></div></div></section>
<section class="sec alt" id="how"><div class="wrap"><div class="center-head"><div class="eyebrow">How it works</div><h2 class="h2">Three steps, and you&rsquo;re set.</h2></div>
''' + step3([('Choose your checks', 'Tick the ones you want to see. They go into every tenant&rsquo;s passport by themselves.'), ('Invite your tenants', 'Add a site and send the invitation. Your tenant gets an email and chooses a password.'), ('See every score', 'As they fill in their dates, each site&rsquo;s score appears in your hub.')]) + f'''</div></section>
<section class="sec" id="ways"><div class="wrap"><div class="center-head"><div class="eyebrow">What it costs</div><h2 class="h2">Your hub is free.</h2><p class="lead">There is one set monthly price for each site, agreed with you first. For each site, you choose:</p></div>
<div class="grid3 pg-gap">
<div class="tile"><h3 class="h3">Your tenant pays and runs it</h3><p>They keep their own records. You see the checks you chose.</p></div>
<div class="tile"><h3 class="h3">You pay, your tenant runs it</h3><p>You cover the cost. They still keep their own records.</p></div>
<div class="tile"><h3 class="h3">You pay and you run it</h3><p>You keep the records yourself, and can give the site its own sign-in.</p></div>
</div></div></section>
''' + qs([
('What can I see?', 'For the checks you chose, whether each one is in date and when it is due. You also see one score for each site and one for all of them.'),
('What can&rsquo;t I see?', 'For a site your tenant runs, you cannot open their certificates, notes, tasks or staff details. Tenants are told exactly what you can see before they join.'),
('Can I change who pays later?', 'Ask us and we will help. If you stop paying for a tenant, they keep their records and have 30 days before they are asked to pay.'),
('How do I get a landlord hub?', 'By invitation. Send us a message, we agree the price for each site with you, and we email you a link to open your hub. The full detail is in the <a href="/terms/landlords/">landlord hub terms</a>.')]) + ask('Want a hub for your sites?', 'landlord', 'Ask about a landlord hub')
multi_page = f'''<section class="sec" id="multi-site"><div class="wrap"><div class="center-head"><div class="eyebrow">Free multi-site hub</div><h1 class="h2">More than one site? See them all from one screen.</h1><p class="lead">If you run two or more premises, one head-office sign-in shows every site&rsquo;s score side by side, so you know which one needs you today without ringing round.</p></div>
<picture><source media="(max-width:700px)" srcset="/img/hub-phone.webp" width="780" height="1690"><img class="hubshot" src="/img/hub-desk.webp" width="1920" height="1770" loading="lazy" alt="The head-office screen in the Tremcore app: three example sites, The Red Lion at 100%, The Station Cafe at 89% and The Village Bakery at 100%, with a list of what needs attention at each one"></picture>
<div class="grid3 pg-gap">
<div class="tile"><h3 class="h3">Every score, one screen</h3><p>Each site has its own score, and there is one for the whole business. Tap a site to see only that one.</p></div>
<div class="tile"><h3 class="h3">What needs attention, and where</h3><p>Anything overdue or due soon, from every site, in one list with the site&rsquo;s name beside it.</p></div>
<div class="tile"><h3 class="h3">A sign-in for each site</h3><p>Give each manager their own. They see only the sites you choose, and you decide whether they can just look, update or have full control.</p></div>
<div class="tile"><h3 class="h3">The right checks for each site</h3><p>A bakery and a pub do not need the same list. Tick which checks each site needs and add your own.</p></div>
<div class="tile"><h3 class="h3">One report for the lot</h3><p>Download a PDF showing every site, every check and every date, ready for an insurer, landlord or head-office meeting.</p></div>
<div class="tile"><h3 class="h3">No extra charge for the hub</h3><p>You pay only for your sites: <span data-price="l1.m0">&pound;14.99</span> a month for the first and <span data-price="l1.m1">&pound;7.99</span> for each one after that. The hub comes with it.</p></div>
</div>
<div class="row hubx-cta">{SIGNUP}<a class="btn ghost" href="/contact/?topic=multisite">Ask about the multi-site hub</a></div></div></section>'''
MDRAFT = f'<div class="quote" role="note">These terms are in effect for Tremcore Managed now. A small number of clauses, in particular the limits on what we are responsible for, are standard wording pending a full solicitor review, and may be refined as that completes; we will tell you of any material change. Questions any time: {EMAIL}.</div>'
managed_terms = f'''<section class="sec"><div class="wrap narrow"><div class="eyebrow">Terms of use</div><h1 class="h2">Terms for Tremcore Managed</h1>{MDRAFT}
<p class="small">These terms are for businesses whose records Tremcore Ltd (company number {CO}) keeps for them. By accepting our invitation you confirm you are signing up for a business and that you are allowed to bind it to these terms. The <a href="/terms/">Terms of use</a> also apply. Where the two differ, these come first.</p>
<h3>1. What we do</h3><p>For each building we have agreed to manage, we set up your passport, agree with you which core checks go in it, enter the dates and certificates you give us or that we collect, keep them up to date, and contact you about a renewal in good time before it is due. We also draw your floor plan. Toolbox Talks and Staff Clock In / Out are included.</p>
<h3>2. What we do not do</h3><p>We do not carry out inspections, tests, servicing or repairs, and we do not give legal, health and safety or fire-safety advice. The cost of contractors is not included in your monthly price. We will not commit you to a contractor&rsquo;s charge without your agreement.</p>
<h3>3. What stays with you</h3><p>You remain responsible for the safety and legal compliance of your premises, including any duties you have as the employer, owner, occupier or responsible person. Using Tremcore Managed does not pass those duties to us. You agree to: give us correct information and copies of your certificates; tell us promptly about changes to the building, its use or its equipment; let contractors in for work you have agreed to; and read and act on the messages we send you.</p>
<h3>4. Who can change what</h3><p>The compliance records for the buildings we manage are view-only for you, and you can open and download them at any time. You run everything else yourself: tasks, emergency information, your team, talks and clock-ins. If a building in your passport is not managed by us, you keep its records yourself. Tell us if you see a mistake and we will put it right.</p>
<h3>5. Price and payment</h3><p>The price for each building is agreed before you start and shown on your invitation. It is taken monthly by card or Direct Debit through our payment provider. With a card your passport opens straight away. With Direct Debit it opens when the first payment clears. Tremcore is not currently VAT registered, so no VAT is added. We will give you at least 30 days&rsquo; written notice before any price rise, and agree with you before adding a building.</p>
<h3>6. If a payment fails</h3><p>We will tell you in the app and by email. If it is not put right within 7 days your account is put on stop, and we stop working on your records until it is paid. Your records are not deleted because of a failed payment.</p>
<h3>7. Cancelling</h3><p>There is no minimum term. Either of us can end Tremcore Managed by giving one month&rsquo;s written notice. We carry on looking after your records until the notice ends. Before then we will send you a copy of them free of charge if you ask. After that they are permanently deleted, as set out in the Terms of use. If you would rather keep the records yourself, ask us about moving to the Self-Managed passport.</p>
<h3>8. Your data</h3><p>Your records belong to you. Our staff can see and change the records of the buildings we manage so that we can do the work. How we handle personal data is in our <a href="/privacy/">Privacy notice</a>.</p>
<h3>9. Our responsibility to you</h3><p>We will do the work in section 1 with reasonable care and skill. We rely on what you and your contractors tell us, and are not responsible for a loss caused by information that was wrong, late or not given to us. To the fullest extent the law allows, our total liability arising from Tremcore Managed is limited to the amount you paid us in the 12 months before the claim arose. We do not exclude or limit our liability for death or personal injury caused by our negligence, for fraud, or for anything else the law does not allow us to limit.</p>
<h3>10. Where we work</h3><p>Tremcore Managed is currently offered within 30 miles of Medway.</p>
<h3>11. Changes and law</h3><p>We will tell you at least 30 days before any material change to these terms. They are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction.</p>
</div></section>'''

import re
home = re.sub(r'@@ICO:([a-z0-9-]+)( lg)?@@', lambda m: ico(m[1], (m[2] or '').strip()), home)
home = home.replace('@@QUOTES@@', quotes_html)
home = home.replace('@@CORE@@', CORE_BAR).replace('@@ASKUP@@', ask_menu('cband')).replace('@@PHONE@@', PHONE3D).replace('@@PLAY@@', PLAY)
passport = passport.replace('@@PHONE@@', PHONE3D)
page('/', 'Tremcore | Compliance passports for commercial premises', 'One clear view of certificates, due dates and reminders across your commercial properties.', home, '/', extra_css='home.css')
page('/passport/', 'The passport | Tremcore', 'The checks that keep a building safe, with traffic lights and reminders, in one place.', passport, '/passport/')
page('/what-you-get/', 'What you get | Tremcore', 'The Self-Managed Compliance Passport: what you get, and what it costs.', what, '/what-you-get/')
page('/how-it-works/', 'How it works | Tremcore', 'Simple to start, easy to live with. Common questions answered.', how, '/how-it-works/')
page('/contact/', 'Contact us | Tremcore', 'Ask us a question about the Compliance Passport.', contact, '/contact/')
page('/404/', 'Page not found | Tremcore', 'That page could not be found.', '<section class="sec"><div class="wrap center-head"><div class="eyebrow">Page not found</div><h1 class="h2">Sorry, we can&rsquo;t find that page</h1><p class="lead">It may have moved, or the link may be out of date.</p><div class="row" style="justify-content:center;margin-top:28px"><a class="btn solid" href="/">Go to the home page</a><a class="btn ghost" href="/contact/">Contact us</a></div></div></section>', '', noindex=True)
print('built the pages')
page('/privacy/', 'Privacy notice | Tremcore', 'How Tremcore uses your information.', privacy, '/privacy/', noindex=True)
page('/register/', 'Register your interest | Tremcore', 'Be first to know when the Tremcore Compliance Passport opens.', register, '/register/')
page('/terms/', 'Terms of use | Tremcore', 'Terms for the Self-Managed Compliance Passport.', terms, '/terms/', noindex=True)
page('/managed/', 'Tremcore Managed | Tremcore', 'We keep your compliance passport up to date for you. Currently available around Medway.', managed_page, '/managed/')
page('/landlords/', 'Landlord hub | Tremcore', 'See which checks are in date at every site you let, on one screen.', landlord_page, '/landlords/')
page('/multi-site/', 'Free multi-site hub | Tremcore', 'More than one site? See every score from one screen, at no extra charge.', multi_page, '/what-you-get/')
LDRAFT = MDRAFT.replace('These terms are in effect for Tremcore Managed now.', 'These terms are in effect for landlord hubs now.')
# What these say must match migration 0056 and web/public/app/landlord.js: who sees what, who pays, and what happens when a site leaves.
landlord_terms = f'''<section class="sec"><div class="wrap narrow"><div class="eyebrow">Terms of use</div><h1 class="h2">Terms for landlord hubs</h1>{LDRAFT}
<p class="small">These terms are for landlords who have a hub from Tremcore Ltd (company number 17507064). By accepting our invitation you confirm you are signing up for a business and that you are allowed to bind it to these terms. The <a href="/terms/">Terms of use</a> also apply. Where the two differ, these come first.</p>
<h3>1. What the hub is</h3><p>The hub shows you whether the checks you choose are recorded as in date at each of your sites, and when they are due. It is free and by invitation. It is a record-keeping tool: we do not inspect your premises, check that a certificate is genuine, or give legal, health and safety or fire-safety advice.</p>
<h3>2. What you can see</h3><p>For a site your tenant runs, you see the score, and for each check you chose, whether it is in date and when it is due. You cannot open your tenant&rsquo;s certificates, notes, tasks or staff details. For a site you run yourself, you keep the records and can see all of them.</p>
<h3>3. What stays with you</h3><p>The dates come from whoever keeps the records, and we do not check them. A green score does not mean a building is safe or meets the law. Having a hub does not change your duties, or your tenant&rsquo;s, under the lease or the law. Please ask your tenant for the certificate itself when you need proof.</p>
<h3>4. Choosing checks and inviting tenants</h3><p>The checks you choose are added to every tenant&rsquo;s list. You decide which ones to ask for, and your tenant stays responsible for deciding what applies to their premises. Only invite people who rent from you, and only give us their details if you are allowed to. The invitation tells your tenant who you are and exactly what you will see before they agree.</p>
<h3>5. Price and payment</h3><p>There is one set monthly price for each site, agreed with you and shown on your invitation. For each site you choose who pays: you or your tenant. You only pay for the sites you choose to pay for, in one monthly payment by card or Direct Debit through our payment provider. With a card, a site opens straight away. With Direct Debit, it opens when the first payment clears. Adding or removing a site changes your next payment, with no part-month charge or refund. Tremcore is not currently VAT registered, so no VAT is added. We will give you at least 30 days&rsquo; written notice before any price rise.</p>
<h3>6. If a payment fails</h3><p>We will tell you in your hub and by email. If it is not put right within 7 days, the sites you pay for are put on stop, including for your tenants, until it is paid. Records are not deleted because of a failed payment. Tenants who pay for themselves are not affected.</p>
<h3>7. Removing a site</h3><p>You can remove a site at any time.</p><p><b>If your tenant runs it:</b> you stop seeing it, and if you were paying, you stop from your next payment. Your tenant keeps their records. Where you were paying, their passport stays open for 30 days at no charge. After that they can carry on by paying the same monthly price themselves.</p><p><b>If you run it:</b> the site and its records are permanently deleted. Save anything you need first.</p>
<h3>8. Closing your hub</h3><p>There is no minimum term. Either of us can close your hub by giving one month&rsquo;s written notice. When it closes, tenants keep their own passports as set out in section 7, and the records of any site you run yourself are permanently deleted. Before then we will send you a copy of those records free of charge if you ask.</p>
<h3>9. Your data</h3><p>Records belong to whoever keeps them: your tenant for a site they run, you for a site you run. Use what you see in the hub only to manage your premises, and do not share it with anyone who does not need it. Our staff see each site&rsquo;s name, address and score, not its records. How we handle personal data is in our <a href="/privacy/">Privacy notice</a>.</p>
<h3>10. Our responsibility to you</h3><p>We will run the hub with reasonable care and skill. We are not responsible for a loss caused by a date or record that was wrong, late or missing. To the fullest extent the law allows, our total liability arising from your hub is limited to the amount you paid us in the 12 months before the claim arose. We do not exclude or limit our liability for death or personal injury caused by our negligence, for fraud, or for anything else the law does not allow us to limit.</p>
<h3>11. Changes and law</h3><p>We will tell you at least 30 days before any material change to these terms. They are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction.</p>
</div></section>'''
page('/terms/landlords/', 'Terms for landlord hubs | Tremcore', 'Terms for landlord hubs.', landlord_terms, '/terms/landlords/', noindex=True)
page('/terms/managed/', 'Terms for Tremcore Managed | Tremcore', 'Terms for Tremcore Managed.', managed_terms, '/terms/managed/', noindex=True)
_pub = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
open(os.path.join(_pub, 'sitemap.xml'), 'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{SITE}{p}</loc></url>\n' for p in MAPPED) + '</urlset>\n')
open(os.path.join(_pub, 'robots.txt'), 'w').write('User-agent: facebookexternalhit\nUser-agent: WhatsApp\nAllow: /\n\nUser-agent: *\nDisallow: /app/\nDisallow: /clock/\nDisallow: /api/\n\nSitemap: ' + SITE + '/sitemap.xml\n')
