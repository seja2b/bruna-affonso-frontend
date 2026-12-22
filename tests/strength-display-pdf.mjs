import { build } from 'esbuild'
import { rm } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PDFDocument, PDFPage } from 'pdf-lib'
import axios from 'axios'

const files = ['tests/strength-component.tmp.mjs', 'tests/strength-pdf.tmp.mjs']
const config = { bundle:true, platform:'node', format:'esm', packages:'external', loader:{'.css':'empty'}, define:{'import.meta.env':'{}'} }
try {
  const pdfSource = readFileSync('src/utils/assessmentPdf.js','utf8')
  assert.ok(existsSync('public/brand-mark-official.png'))
  assert.ok(pdfSource.includes("fetch('/brand-mark-official.png'"))
  assert.ok(!pdfSource.includes('item.drawRectangle({x:frameX'))
  await build({...config,entryPoints:['src/components/StrengthResults.jsx'],outfile:files[0]})
  await build({...config,entryPoints:['src/utils/assessmentPdf.js'],outfile:files[1]})
  globalThis.localStorage = { getItem:()=>null, removeItem:()=>{} }
  const { default: StrengthResults, ExerciseResult } = await import('./strength-component.tmp.mjs')
  axios.defaults.adapter = async config => {
    if (config.url.endsWith('/missing')) throw new Error('Photo unavailable')
    return { data: new Uint8Array([1,2,3]).buffer, status: 200, statusText: 'OK', headers: {}, config }
  }
  const { generateAssessmentPdf } = await import('./strength-pdf.tmp.mjs')
  const beforeResult = {estimatedOneRm:60,bodyWeightKg:60,relativeStrength:1,classification:'Bom'}
  const currentResult = {estimatedOneRm:72,bodyWeightKg:72,relativeStrength:1,classification:'Bom'}
  // Deliberately contradictory raw inputs: rendering and PDF must follow the saved API results.
  const previous = {id:'initial',sequence:0,bodyAssessment:{weightKg:600,rightArmRelaxedCm:27,rightArmContractedCm:28},strengthTest:{smithSquat:{loadKg:450,repetitions:10}},strengthResults:{exercises:{smithSquat:beforeResult}},enduranceTest:{pushUps:8},photos:[],stageStatuses:{}}
  const cycle = {...previous,id:'current',sequence:1,anamnesis:{routine:'Dado sensível que não deve constar no PDF'},professionalDiagnosis:'Alinhamento postural analisado. Orientação individual registrada.',bodyAssessment:{weightKg:720,rightArmRelaxedCm:29,rightArmContractedCm:30},strengthTest:{smithSquat:{loadKg:540,repetitions:10},pushUps:0,plankSeconds:30,abdominalReps:15},strengthResults:{exercises:{smithSquat:currentResult}},strengthComparison:{referenceCycleId:'initial',currentCycleId:'current',exercises:{smithSquat:{previous:beforeResult,current:currentResult,differenceKg:12,evolutionPercent:20}}},enduranceTest:{pushUps:99,plankSeconds:99,abdominalReps:99},startedAt:'2026-09-01',deadlineAt:'2026-09-08',progress:100}
  const html = renderToStaticMarkup(React.createElement(StrengthResults,{cycle,previous,comparison:true}))
  for (const text of ['Avaliação anterior × atual','60,00 kg','72,00 kg','1,00x','Bom','+12,00 kg','+20,00%','Entenda sua classificação']) assert.ok(html.includes(text),text)
  for (const exercise of ['closeGripPulldown','seatedDumbbellPress']) {
    const item = renderToStaticMarkup(React.createElement(ExerciseResult,{cycle,exercise}))
    assert.ok(item.includes('1RM estimado'))
    assert.ok(!/<dt>Resultado|Força relativa|Fraco|Bom|Excelente/.test(item))
  }
  const drawn = []
  const original = PDFPage.prototype.drawText
  let report
  PDFPage.prototype.drawText = function(text, options) { drawn.push({text,options}); return original.call(this,text,options) }
  try {
    report = await generateAssessmentPdf({cycle,previous,student:{name:'Aluna Teste'},settings:{},professional:true,weeks:[
      {trainingNumber:1,weekNumber:1,exercises:[{exerciseName:'Agachamento',weight:'50',reps:'10'}]},
      {trainingNumber:1,weekNumber:2,exercises:[{exerciseName:'Agachamento',weight:'55',reps:'8'}]},
      {trainingNumber:1,weekNumber:3,exercises:[{exerciseName:'Agachamento',weight:'60',reps:'8'}]}
    ]})
  } finally { PDFPage.prototype.drawText = original }
  assert.equal(report.filename,'reavaliacao-1-aluna-teste.pdf')
  assert.ok((await PDFDocument.load(await report.blob.arrayBuffer())).getPageCount()>0)
  const text = drawn.map(item=>item.text).join('\n')
  const studentName = drawn.find(item=>item.text==='Aluna Teste')
  assert.ok(studentName)
  assert.equal(studentName.options.font.name,'Helvetica-Bold')
  for (const expected of ['1RM estimado: 72,00 kg','Força relativa: 1,00x','Resultado: Bom','+12,00 kg','+20,00%','Flexões até a falha: 0','Prancha até a falha (segundos): 30','Abdominal em 1 minuto: 15','Flexões: 8 -> 0','Braço direito relaxado (cm): 29','Braço direito contraído (cm): 30','Braço direito relaxado (cm): 27 -> 29','Braço direito contraído (cm): 28 -> 30']) assert.ok(text.includes(expected),expected)
  for (const expected of ['EVOLUÇÃO DE CARGAS','Treino 01 - ciclo de 6 semanas','Agachamento','50 kg','55 kg','60 kg']) assert.ok(text.includes(expected),expected)
  for (const expected of ['Diagnóstico e parecer profissional','Alinhamento postural analisado. Orientação individual registrada.']) assert.ok(text.includes(expected),expected)
  assert.ok(!text.includes('Dado sensível que não deve constar no PDF'))
  assert.ok(!text.includes('Progresso:'))
  assert.ok(!text.includes('99'))
  assert.ok(!text.includes('Invalid Date'))
  // An incomplete cycle and legacy out-of-range weeks must still generate a valid PDF.
  // A long reply must be paginated line by line, not clipped under the footer.
  const longDrawn = []
  PDFPage.prototype.drawText = function(text,options){
    longDrawn.push({text,options})
    return original.call(this,text,options)
  }
  const oldFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('Logo unavailable') }
  try {
    const incomplete = await generateAssessmentPdf({
      cycle: {sequence:0,anamnesis:{routine:'Início — ' + 'W'.repeat(240) + '\n' + 'resposta longa '.repeat(800) + ' FINAL-DO-TEXTO ✅'},photos:[]},
      student:{name:'Jose\u0301 da Silva'},professional:true,weeks:[
        {weekNumber:7,exercises:[{exerciseName:'Treino antigo',weight:'20'}]},
        {weekNumber:'1',exercises:[{exerciseName:'Exercício '.repeat(20),weight:'0'}]},
        {weekNumber:2,exercises:[null,{exerciseName:123,weight:'50'}]}
      ]
    })
    assert.equal(incomplete.filename,'avaliacao-inicial-jose-da-silva.pdf')
    assert.ok((await PDFDocument.load(await incomplete.blob.arrayBuffer())).getPageCount()>0)
    assert.ok(!longDrawn.some(({text})=>text.includes('FINAL-DO-TEXTO')))
    assert.ok(longDrawn.some(({text})=>text.includes('José da Silva')))
    assert.ok(longDrawn.some(({text})=>text.includes('0 kg')))
    for (const {text,options} of longDrawn) {
      assert.ok(options.y >= 20, `texto fora da página: ${text}`)
      assert.ok(options.x+options.font.widthOfTextAtSize(text,options.size)<=595.28,`texto excede largura: ${text}`)
    }
  } finally { PDFPage.prototype.drawText=original; globalThis.fetch=oldFetch }
  // Synthetic large photos: verify scaling, cleanup, partial failure and
  // that the generated PDF still opens with a valid embedded image.
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxyiiiv3E8w//Z','base64')
  let closed=0, converted=0
  globalThis.createImageBitmap=async()=>({width:3000,height:4000,close(){closed++}})
  globalThis.document={createElement:()=>({
    getContext:()=>({fillRect(){},drawImage(){}}),
    toBlob(callback,mime){assert.equal(mime,'image/jpeg');assert.equal(this.width,750);assert.equal(this.height,1000);converted++;callback(new Blob([jpeg],{type:mime}))}
  })}
  const progress=[]
  const photosReport=await generateAssessmentPdf({cycle:{sequence:0,photos:[
    {url:'/assessments/photos/1',mimeType:'image/png',view:'FRONT'},
    {url:'/assessments/photos/2',mimeType:'image/webp',view:'BACK'},
    {url:'/assessments/photos/3',mimeType:'image/jpeg',view:'LEFT'},
    {url:'/assessments/photos/missing',view:'RIGHT'}
  ]},student:{name:'Aluna Teste'},professional:true,onProgress:item=>progress.push(item)})
  assert.equal(converted,2)
  assert.equal(closed,2)
  assert.deepEqual(photosReport.unavailablePhotos,[])
  assert.deepEqual(progress.at(-1),{processedPhotos:2,totalPhotos:2})
  assert.ok((await PDFDocument.load(await photosReport.blob.arrayBuffer())).getPageCount()>1)
  console.log('PASS: PDF real, comparação, dados incompletos, cargas antigas, paginação e fotos com falha parcial')
} finally { await Promise.all(files.map(path=>rm(path,{force:true}))) }

