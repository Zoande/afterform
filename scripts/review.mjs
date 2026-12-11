import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

// Run against the Vite development server so the isolated camera fixture can import the real client.
const base = process.env.REVIEW_URL || 'http://127.0.0.1:3000'
const out = process.env.REVIEW_DIR || '.review'
await mkdir(out, { recursive: true })
const software = process.env.SOFTWARE_GPU === '1'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: [
    '--no-sandbox',
    ...(software
      ? [
          '--enable-unsafe-webgpu',
          '--enable-unsafe-swiftshader',
          '--use-webgpu-adapter=swiftshader',
          '--use-angle=swiftshader',
          '--enable-features=Vulkan,SkiaGraphite',
          '--use-vulkan=swiftshader',
          '--disable-vulkan-surface',
        ]
      : []),
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base)
  await page.locator('#bar .slot').first().waitFor()
  assert.equal(await page.locator('#bar .slot').count(), 9)
  assert.equal(await page.locator('#panel').isVisible(), false)
  assert.equal(await page.locator('h1,nav').count(), 0)
  await page.keyboard.press('Tab')
  await page.getByRole('heading', { name: 'Field pack', exact: true }).waitFor()
  assert.equal(await page.locator('.invgrid button').count(), 27)
  await page.keyboard.press('Tab')
  await page.keyboard.press('F2')
  await page.getByText('Diagnostics and capture', {exact:true}).click()
  const capture = page.waitForEvent('download')
  await page.getByRole('button',{name:'Capture image'}).click()
  await (await capture).saveAs(path.join(out,'first-awakening.png'))
  await page.getByRole('button', { name: 'Issue test supplies' }).click()
  await page.keyboard.press('F2')
  await page.keyboard.press('Tab')
  assert.ok((await page.locator('.invgrid button[aria-label*="Wall panel"]').count()) > 0)
  await page.getByRole('button', {name:/Hotbar .*Vascular timber/}).click()
  await page.getByRole('button', {name:'Split stack',exact:true}).click()
  await page.getByRole('button',{name:'Backpack 1 · empty',exact:true}).click()
  assert.equal(await page.getByRole('button',{name:'Backpack 1 · Vascular timber × 3',exact:true}).count(),1)
  await page.keyboard.press('Tab')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(500)
  await page.keyboard.up('KeyW')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.waitForTimeout(300)
  await page.reload()
  await page.locator('#bar .slot').first().waitFor()
  await page.keyboard.press('Tab')
  assert.ok((await page.locator('.invgrid button[aria-label*="Wall panel"]').count()) > 0)
  assert.equal(await page.locator('#fatal').isVisible(), false)
  // The visual review uses fixed conditions and separate memory, never the active expedition save.
  await page.route('**/review-harness', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<link rel="stylesheet" href="/src/style.css"><canvas id="view"></canvas><svg id="injury" viewBox="0 0 1000 562" preserveAspectRatio="none"></svg>',
    }),
  )
  await page.goto(base + '/review-harness')
  await page.evaluate(async () => {
    const [{ Renderer }, { Simulation }, { presets }, { Injury }, { give }] = await Promise.all([
      import('/src/client/renderer.ts'),
      import('/src/shared/simulation.ts'),
      import('/src/client/settings.ts'),
      import('/src/client/injury.ts'),
      import('/src/shared/inventory.ts'),
    ])
    const sim = new Simulation(),
      player = sim.join('review'),
      r = await Renderer.create(document.querySelector('canvas'), (s) => {
        throw Error(s)
      })
    const injury = new Injury(document.querySelector('#injury'))
    const sites = [
      ['cave-exit', 0, -9, 1.72, 0.025, 0.02],
      ['oxide-basin', -6, 13, 3.6, 0.12, 0.075],
      ['oxide-storm', -6, 13, 3.6, 0.12, 0.075],
      ['vascular-tree', 162, 50, 1.72, 0.55, 0.44],
      ['growth-plains', 153, 37, 2.1, 0.2, 0.09],
      ['night', -6, 13, 3.6, 0.12, 0.075],
      ['trench', -179, 38, 1.72, 0, 0.03],
      ['trench-flashlight', -179, 38, 1.72, 0, 0.03],
      ['light-injury', 2, 12, 1.72, 0.1, 0.07],
      ['critical-injury', 2, 12, 1.72, 0.1, 0.07],
      ['constructed-shelter', -5, 4, 1.72, -0.18, 0.075],
    ]
    function buildShelter() {
      const x = -6,
        z = 13
      const put = (part, tx, tz, fx, fz, yaw = 0) => {
        player.pos = [fx, sim.world.height(fx, fz), fz]
        player.grounded = true
        give(player.slots, part, 1)
        player.slot = player.slots.findIndex((s) => s?.item === part)
        const intent = { part, x: tx, z: tz, yaw },
          prediction = sim.placement(player, intent)
        if (
          !sim.apply({ player: player.id, seq: player.seq + 1, action: { type: 'place', intent } })
        )
          throw Error(part + ' fixture: ' + prediction.reason)
      }
      put('floor', x, z, x, z - 4.3)
      put('wall', x, z + 1.93, x, z - 2.6)
      put('wall', x - 1.94, z, x + 2.7, z)
      put('roof', x, z + 1.3, x, z - 2.8)
      put('lamp', x + 0.8, z + 0.4, x, z - 2.8)
    }
    window.captureReview = async (index) => {
      const [name, x, z, height, yaw, pitch] = sites[index],
        t = sim.state
      if (name === 'constructed-shelter') buildShelter()
      const preset =
        name === 'oxide-storm'
          ? 'Oxide storm'
          : name === 'growth-plains'
            ? 'Sickly daylight'
            : name === 'night'
              ? 'Cold night'
              : 'Original direction'
      t.clock = name === 'night' ? 0.77 : 0.3
      t.storm = name === 'oxide-storm' ? 1 : 0
      const eye = [x, sim.world.height(x, z) + height, z]
      const draw = () =>
        r.draw(
          sim.world,
          t,
          { eye, yaw, pitch, flash: name === 'trench-flashlight' },
          presets[preset],
          32,
        )
      draw()
      await new Promise((resolve) => setTimeout(resolve, 300))
      const durations = []
      for (let j = 0; j < 7; j++) {
        const begin = performance.now()
        draw()
        await r.completed()
        durations.push(performance.now() - begin)
      }
      const pending = r.capture()
      draw()
      const blob = await pending
      const level = name === 'critical-injury' ? 12 : name === 'light-injury' ? 81 : 100
      injury.set(level, false)
      const png = await createImageBitmap(blob)
      // Composite the actual GUI stain mask with GPU readback for headless compositor compatibility.
      const sheet = new OffscreenCanvas(png.width, png.height),
        ctx = sheet.getContext('2d')
      ctx.drawImage(png, 0, 0)
      png.close()
      if (level < 100) {
        const svg = document.querySelector('#injury').cloneNode(true)
        svg.setAttribute('width', String(sheet.width))
        svg.setAttribute('height', String(sheet.height))
        const image = new Image()
        image.src =
          'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(new XMLSerializer().serializeToString(svg))
        await image.decode()
        ctx.drawImage(image, 0, 0)
      }
      const reader = new FileReader()
      reader.readAsDataURL(await sheet.convertToBlob())
      const data = await new Promise(
        (resolve) => (reader.onload = () => resolve(reader.result.split(',')[1])),
      )
      return {
        name,
        data,
        stats: { ...r.stats },
        adapter: r.adapter,
        frameMs: durations.slice(2).sort((a, b) => a - b)[2],
      }
    }
  })
  const stats = []
  for (let i = 0; i < 11; i++) {
    const { name, data, ...measurement } = await page.evaluate((i) => window.captureReview(i), i)
    await writeFile(path.join(out, name + '.png'), Buffer.from(data, 'base64'))
    stats.push({ name, ...measurement })
    console.log(
      name,
      measurement.frameMs.toFixed(1) + ' ms',
      measurement.stats.triangles + ' triangles',
    )
  }
  await page.goto(base + '/afterform_field_study_02.html')
  await page.addStyleTag({content:'body > :not(canvas){visibility:hidden!important}'})
  for (const preset of ['baseline','dust','growth','cold']){
    await page.locator('[data-preset="'+preset+'"]').evaluate(button=>button.click())
    await page.waitForTimeout(350)
    await page.locator('#view').screenshot({path:path.join(out,'reference-'+preset+'.png')})
  }
  assert.deepEqual(errors, [])
  await writeFile(path.join(out, 'measurements.json'), JSON.stringify(stats, null, 2))
} finally {
  await browser.close()
}
