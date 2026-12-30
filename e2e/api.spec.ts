import { readFileSync } from 'node:fs'
import { expect, test, type APIResponse } from '@playwright/test'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

// The running planner is asked for everything, and every answer must be exactly what the documentation promises.
const doc = JSON.parse(readFileSync('../web/public/docs/openapi.json', 'utf8'))
const ajv = new Ajv2020({ strict: false, allErrors: true })
addFormats.default(ajv)
ajv.addSchema({ $id: 'doc', components: doc.components })
const absolute = (x: unknown): unknown => JSON.parse(JSON.stringify(x).replaceAll('"#/components', '"doc#/components'))
function fits(schema: unknown, answer: unknown, what: string) {
  const check = ajv.compile(absolute(schema) as object)
  expect(check(answer), `${what}: ${ajv.errorsText(check.errors)}`).toBe(true)
}
/** The answer has this code, and the documentation knows both the code and the body. */
async function promised(answer: APIResponse, verb: string, path: string, code: number) {
  expect(answer.status(), `${verb} ${path}: ${await answer.text()}`).toBe(code)
  const r = doc.paths[path][verb].responses[code]
  expect(r, `${verb} ${path} may answer ${code}`).toBeTruthy()
  const body = await answer.json()
  fits((r.$ref ? doc.components.responses[r.$ref.split('/').pop()] : r).content['application/json'].schema, body, `${verb} ${path} ${code}`)
  return body
}


const departments = '/api/departments'
const one = `${departments}/{id}`
const views = '/api/views/{key}'

test('the answers are what the documentation promises', async ({ request }) => {
  const { id, doc: { roster } } = await promised(await request.post(departments), 'post', departments, 201)
  const url = `${departments}/${id}`
  await promised(await request.get(url), 'get', one, 200)
  await promised(await request.get(`${departments}/aaaaaaaaaaaa`), 'get', one, 404)
  expect(await (await request.get('/healthz')).text()).toBe('ok')

  // Every edit that is described, one after another.
  let version = 1
  const edit = async (change: object, code = 200, seen = version) => {
    const answer = await promised(await request.post(`${url}/edit`, { data: { version: seen, change } }), 'post', `${one}/edit`, code)
    if (code === 200) version = answer.version
    return answer
  }
  const { key } = await promised(await request.post(`${url}/view`, { data: {} }), 'post', `${one}/view`, 200)
  await promised(await request.get(`/api/views/${key}`), 'get', views, 422) // nothing is published yet
  await edit({ kind: 'shift', person: 'n9', day: 3, shift: 2 })
  await edit({ kind: 'shift', person: 'n10', day: 9, shift: 2 })
  await edit({ kind: 'shift', person: 'n10', day: 9, shift: 1 }, 409, 1)
  await edit({ kind: 'shift', person: 'nobody', day: 9, shift: 1 }, 422)
  await edit({ kind: 'dance' }, 422)
  const swaps = await promised(await request.get(`${url}/swaps?person=n9&day=3`), 'get', `${one}/swaps`, 200)
  expect(swaps[0]).toMatchObject({ person: 'n10', day: 9, shift: 2 })
  await promised(await request.get(`${url}/swaps?person=nobody&day=3`), 'get', `${one}/swaps`, 422)
  await edit({ kind: 'swap', person: 'n9', day: 3, other: 'n10', to: 9 })
  await edit({ kind: 'unpin', person: 'n9', day: 9 })
  await edit({ kind: 'absence', person: 'n11', day: 3, to: 6, why: 'ill' })
  await edit({ kind: 'return', person: 'n11', day: 4 })
  await edit({ kind: 'wish', person: 'n9', day: 5, want: 0 })
  await edit({ kind: 'wish', person: 'n9', day: 5, want: null })
  await edit({ kind: 'need', group: 'nurses', day: 5, shift: 1, count: 5 })
  await edit({ kind: 'publish' })
  await edit({ kind: 'next' })
  await edit({ kind: 'undo' })
  const substitutes = await promised(await request.get(`${url}/substitutes?group=nurses&day=14&shift=1`), 'get', `${one}/substitutes`, 200)
  expect(substitutes).toHaveLength(Object.keys(roster).filter((p) => p.startsWith('n')).length)
  await promised(await request.get(`${url}/substitutes?group=cooks&day=14&shift=1`), 'get', `${one}/substitutes`, 422)

  // The staff have their own key; files have their own kinds.
  const seen = await promised(await request.get(`/api/views/${key}`), 'get', views, 200)
  expect(seen.id).toBe('')
  for (const [real, path] of [[url, one], [`/api/views/${key}`, views]] as const) {
    for (const [file, name] of [['people/n9.ics', 'people/{person}.ics'], ['table.csv', 'table.csv']] as const) {
      const answer = await request.get(`${real}/${file}`)
      expect(answer.status()).toBe(200)
      expect(Object.keys(doc.paths[`${path}/${name}`].get.responses[200].content)).toEqual([answer.headers()['content-type']!.split(';')[0]])
    }
    await promised(await request.get(`${real}/people/nobody.ics`), 'get', `${path}/people/{person}.ics`, 404)
  }
  const fresh = await promised(await request.post(`${url}/view`, { data: { fresh: true } }), 'post', `${one}/view`, 200)
  expect(fresh.key).not.toBe(key)
  await promised(await request.get(`/api/views/${key}`), 'get', views, 404)
  await edit({ kind: 'clear' })
})

test('the calculation tells what the documentation promises', async ({ request, baseURL }) => {
  test.setTimeout(150_000)
  const plan = `${one}/plan`
  const { id } = await (await request.post(departments)).json()
  await promised(await request.get(`${departments}/aaaaaaaaaaaa/plan`), 'get', plan, 404)
  await promised(await request.get(`${departments}/${id}/plan?mode=wild`), 'get', plan, 422)
  const messages = doc.paths[plan].get['x-messages'] as { schema: { $ref: string } }[]
  const known = messages.flatMap(({ schema }) => doc.components.schemas[schema.$ref.split('/').pop()!].properties.stage.enum.map((s: string) => [s, schema]))
  const listen = async () => {
    const answer = await fetch(`${baseURL}${departments}/${id}/plan?mode=new`)
    const news = (await answer.text()).split('\n\n').filter(Boolean).map((x) => JSON.parse(x.replace(/^data: /, '')))
    for (const n of news) fits(Object.fromEntries(known)[n.stage], n, `the plan, ${n.stage}`)
    return news.map((n) => n.stage)
  }
  const stages = await listen()
  expect(stages[0]).toBe('waiting')
  expect(stages.at(-1)).toBe('done')
  const saved = await promised(await request.get(`${departments}/${id}`), 'get', one, 200)
  expect(saved.version).toBe(2)
  expect(saved.doc.result.mode).toBe('new')

  // A morning right after a night, fixed by hand: no roster can have it.
  let { version } = await (await request.post(`${departments}/${id}/edit`, { data: { version: 2, change: { kind: 'clear' } } })).json()
  for (const [day, shift] of [[3, 2], [4, 1]]) version = (await (await request.post(`${departments}/${id}/edit`, { data: { version, change: { kind: 'shift', person: 'n9', day, shift } } })).json()).version
  expect((await listen()).at(-1)).toBe('impossible')
})

test('the page of the documentation makes a department and changes it', async ({ page }) => {
  await page.goto('/docs/')
  await expect(page.getByRole('heading', { name: 'API Зміна' })).toBeVisible()
  // The address of the new department is put into the fields of the other requests.
  for (const [id, code] of [['#createDepartment', /^201 /], ['#edit', /^200 /], ['#swaps', /^200 /]] as const) {
    const card = page.locator(id)
    await card.getByText('Спробувати').click()
    await card.getByRole('button', { name: 'Надіслати' }).click()
    await expect(card.locator('.answer .ok')).toHaveText(code)
  }
  await expect(page.locator('#plan').getByText('SSE')).toBeVisible()
})
