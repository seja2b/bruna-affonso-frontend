import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import api from '../services/api'
import { strengthExercises, strengthRows, classificationExplanation, cycleLabel, resistanceResults } from './strengthResults'
import { buildExerciseEvolution, evolutionSummary } from './trackingEvolution'
import { pdfFilename, validatePdfBlob } from './pdfDownload'

const labels={weightKg:'Peso (kg)',heightCm:'Altura (cm)',waistCm:'Cintura (cm)',hipCm:'Quadril (cm)',rightArmCm:'Braço direito (cm)',rightArmRelaxedCm:'Braço direito relaxado (cm)',rightArmContractedCm:'Braço direito contraído (cm)',leftArmCm:'Braço esquerdo (cm)',rightThighCm:'Coxa direita (cm)',leftThighCm:'Coxa esquerda (cm)',smithSquat:'Agachamento no Smith',closeGripPulldown:'Puxador Fechado',seatedDumbbellPress:'Desenvolvimento sentado',deadlift:'Levantamento Terra'}
const anamnesisLabels={motivationAndInstagram:'Motivação, origem e Instagram',personalTrainerExperience:'Experiência com personal e consultoria',routine:'Rotina diária',trainingDifficulties:'Dificuldades com a rotina de treinos',fatigueLevel:'Nível de cansaço (0 a 10)',sleepHours:'Horas de sono',sleepQuality:'Qualidade do sono',waterLiters:'Litros de água por dia',nutrition:'Alimentação, nutricionista e suplementos',smokingAndAlcohol:'Tabagismo e bebidas alcoólicas',healthAndMedication:'Saúde, tratamentos e medicações',currentSymptoms:'Sintomas atuais',injuryHistory:'Histórico de lesões',surgeryHistory:'Histórico de cirurgias',allergies:'Alergias',currentPain:'Dores atuais',effortDiscomfort:'Desconforto ao realizar esforço',goals:'Objetivos',bodyPerception:'Percepção corporal',currentExercises:'Treino atual',cardio:'Exercícios aeróbios',weeklyFrequency:'Frequência semanal pretendida',trainingLocation:'Local de treino e aparelhos',trainingMinutes:'Tempo disponível para treino (minutos)',muscleEmphasis:'Grupos musculares prioritários',effortPreference:'Preferência de esforço',exercisePreferences:'Preferências de exercícios',methodPreferences:'Preferências de metodologia',relevantNotes:'Observações',routineChanges:'Mudanças na rotina desde a última avaliação',wellbeingChanges:'Mudanças na disposição, sono ou humor',workoutFeedback:'Avaliação do formato e seleção dos treinos',currentBodyPerception:'Percepção corporal atual e mudanças percebidas',trainingDedicationScore:'Dedicação aos treinos (0 a 10)',nutritionHydrationScore:'Alimentação e hidratação (0 a 10)'}
const stageLabels={ANAMNESIS:'Anamnese',BODY:'Avaliação antropométrica',POSTURAL:'Avaliação postural',STRENGTH:'Teste de força',ENDURANCE:'Teste cardiorrespiratório'}
const statusLabels={PENDING:'Pendente',IN_PROGRESS:'Em andamento',COMPLETED:'Concluída'}
const valueLabels={YES:'Sim',NO:'Não',BIKE:'Bicicleta',TREADMILL:'Esteira',TREADMILL_5MIN:'Corrida na esteira - 5 minutos',WALKING_6MIN:'Caminhada - 6 minutos'}
const safe = value => {
  if (value === null || value === undefined || value === '') return '-'
  const text = typeof value === 'string' && Object.prototype.hasOwnProperty.call(valueLabels, value) ? valueLabels[value] : String(value)
  return text.normalize('NFC').replace(/→/g, ' -> ').replace(/[–—−]/g, '-')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
    .replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[^\n\x20-\x7E\xA0-\xFF]/gu, '?')
}
const hasValue=(value)=>value!==null&&value!==undefined&&value!==''
const formatDate=(value)=>{if(!value)return 'Não informado';const date=new Date(value);return Number.isNaN(date.getTime())?'Não informado':date.toLocaleDateString('pt-BR')}
function wrap(text, font, size, width) {
  const lines = []
  const fits = value => font.widthOfTextAtSize(value, size) <= width
  for (const paragraph of safe(text).split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (fits(next)) { line = next; continue }
      if (line) { lines.push(line); line = '' }
      // Never overflow the page, even with URLs or a word without spaces.
      for (const char of word) {
        if (line && !fits(line + char)) { lines.push(line); line = '' }
        line += char
      }
    }
    lines.push(line)
  }
  return lines
}

function loadImage(blob) {
  const source = URL.createObjectURL(blob)
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ image, release: () => URL.revokeObjectURL(source) })
    image.onerror = () => { URL.revokeObjectURL(source); reject(new Error('Imagem inválida')) }
    image.src = source
  })
}

// Downsample ALL photo types before embedding. A cycle can contain 24 photos
// (48 on reassessment); embedding full-resolution PNGs exhausts mobile memory.
async function embedPhoto(pdf, response, mime) {
  const blob = new Blob([response.data], { type: mime || response.headers?.['content-type'] || 'image/jpeg' })
  let image, release, canvas
  try {
    if (typeof createImageBitmap === 'function') {
      try { image = await createImageBitmap(blob); release = () => image.close() } catch { /* HTML image fallback */ }
    }
    if (!image) ({ image, release } = await loadImage(blob))
    const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height
    if (!(width > 0 && height > 0)) throw new Error('Imagem inválida')
    const scale = Math.min(1, 1000 / Math.max(width, height))
    canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Não foi possível preparar a foto')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const converted = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .86))
    if (!converted) throw new Error('Não foi possível converter a foto')
    return await pdf.embedJpg(await converted.arrayBuffer())
  } finally {
    release?.()
    if (canvas) { canvas.width = 0; canvas.height = 0 }
  }
}
const officialBlue=rgb(1/255,50/255,200/255)
const officialNavy=rgb(1/255,4/255,26/255)
const reportPhotoViews={FRONT:'Frente',BACK:'Costas'}

export async function generateAssessmentPdf({cycle,previous,student,professional=false,weeks=[],trackingAvailable=true,onProgress=()=>{}}){
  if (!cycle || typeof cycle !== 'object') throw new Error('Avaliação indisponível. Atualize a página e tente novamente.')
  const unavailablePhotos = []
  const includedPhotoCount = photos => (Array.isArray(photos) ? photos.filter(photo=>Object.prototype.hasOwnProperty.call(reportPhotoViews,photo?.view)).length : 0)
  const totalPhotos = includedPhotoCount(previous?.photos) + includedPhotoCount(cycle.photos)
  let processedPhotos = 0
  const pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);let page,y
  const addPage=()=>{page=pdf.addPage([595.28,841.89]);y=740};addPage()
  const ensure=(height=18)=>{if(y-height<45)addPage()}
  const title=(text,minContent=16)=>{
    const lines=wrap(text,bold,13,507), topGap=y<735?10:0
    ensure(topGap+lines.length*16+9+Math.min(minContent,150));y-=topGap
    for(const line of lines){ensure(16);page.drawText(line,{x:44,y,size:13,font:bold,color:rgb(.15,.23,.42)});y-=16}
    y-=9
  }
  const row=(label,value)=>{
    const lines=wrap(`${label}: ${safe(value)}`,regular,9,501)
    for(const line of lines){ensure(14);if(line)page.drawText(line,{x:50,y,size:9,font:regular,color:rgb(.12,.16,.25)});y-=14}
    y-=5
  }
  const paragraph=(value)=>{
    const lines=wrap(value,regular,9,501)
    for(const line of lines){ensure(14);if(line)page.drawText(line,{x:50,y,size:9,font:regular,color:rgb(.12,.16,.25)});y-=14}
    y-=8
  }
  const reportPhotos=(photos)=>Object.keys(reportPhotoViews).map(view=>(photos||[]).find(photo=>photo.view===view)).filter(Boolean)
  const photosSection=async(photos,heading)=>{
    const selected=reportPhotos(photos)
    if(!selected.length)return
    title(heading,195)
    for(const photo of selected){
      const label=reportPhotoViews[photo.view]||photo?.view||'Sem identificação'
      try{
        const response=await api.get(photo.url,{responseType:'arraybuffer',timeout:15000})
        const image=await embedPhoto(pdf,response,photo.mimeType),dimensions=image.scaleToFit(170,170)
        ensure(dimensions.height+25)
        page.drawImage(image,{x:50,y:y-dimensions.height,width:dimensions.width,height:dimensions.height})
        page.drawText(safe(label),{x:50,y:y-dimensions.height-12,size:8,font:regular,color:rgb(.44,.48,.55)})
        y-=dimensions.height+25
      }catch{
        unavailablePhotos.push(label)
        row(`Foto ${label}`,'Imagem privada indisponível')
      }finally{
        processedPhotos++
        onProgress({processedPhotos,totalPhotos})
      }
    }
  }
  const comparisonPhotosSection=async(beforePhotos,afterPhotos)=>{
    const pairs=Object.keys(reportPhotoViews).map(view=>[(beforePhotos||[]).find(photo=>photo.view===view),(afterPhotos||[]).find(photo=>photo.view===view),view]).filter(([before,after])=>before&&after)
    if(!pairs.length)return
    title('Comparação postural - antes e depois',224)
    for(const [before,after,view] of pairs){
      ensure(224);page.drawText(reportPhotoViews[view],{x:50,y,size:11,font:bold,color:rgb(.15,.23,.42)});y-=18
      for(const [photo,column,label] of [[before,0,'Avaliação anterior'],[after,1,'Reavaliação atual']]){
        const x=50+column*250
        try{const response=await api.get(photo.url,{responseType:'arraybuffer',timeout:15000}),image=await embedPhoto(pdf,response,photo.mimeType),dimensions=image.scaleToFit(220,175);page.drawImage(image,{x:x+(220-dimensions.width)/2,y:y-dimensions.height,width:dimensions.width,height:dimensions.height});page.drawText(label,{x,y:y-187,size:8,font:bold,color:rgb(.44,.48,.55)})}
        catch{unavailablePhotos.push(`${reportPhotoViews[view]} - ${label}`);page.drawText(`${label}: imagem indisponível`,{x,y:y-24,size:8,font:regular,color:rgb(.44,.48,.55)})}
        finally{processedPhotos++;onProgress({processedPhotos,totalPhotos})}
      }
      y-=205
    }
  }
/* Rebased implementation retained above.
  const title=(text,minContent=16)=>{const topGap=y<735?10:0;ensure(topGap+25+minContent);y-=topGap;page.drawText(safe(text),{x:44,y,size:13,font:bold,color:rgb(.15,.23,.42)});y-=25}
  const row=(label,value)=>{const lines=wrap(`${label}: ${safe(value)}`);ensure(lines.length*14+5);lines.forEach((line,index)=>page.drawText(line,{x:50,y:y-index*14,size:9,font:regular,color:rgb(.12,.16,.25)}));y-=lines.length*14+5}
  const paragraph=(value)=>{const lines=wrap(value,92);ensure(lines.length*14+8);lines.forEach((line,index)=>page.drawText(line,{x:50,y:y-index*14,size:9,font:regular,color:rgb(.12,.16,.25)}));y-=lines.length*14+8}
  const reportPhotos=(photos)=>Object.keys(reportPhotoViews).map(view=>(photos||[]).find(photo=>photo.view===view)).filter(Boolean)
  const photosSection=async(photos,heading)=>{const selected=reportPhotos(photos);if(!selected.length)return;title(heading);for(let index=0;index<selected.length;index+=2){const group=selected.slice(index,index+2);ensure(210);for(let column=0;column<group.length;column++){const photo=group[column],x=50+column*250;try{const response=await api.get(photo.url,{responseType:'arraybuffer'}),image=await embedPhoto(pdf,response,photo.mimeType),dimensions=image.scaleToFit(220,175);page.drawImage(image,{x:x+(220-dimensions.width)/2,y:y-dimensions.height,width:dimensions.width,height:dimensions.height});page.drawText(reportPhotoViews[photo.view],{x,y:y-187,size:8,font:bold,color:rgb(.44,.48,.55)})}catch(error){page.drawText(`Foto ${reportPhotoViews[photo.view]} indisponível`,{x,y:y-24,size:8,font:regular,color:rgb(.44,.48,.55)})}}y-=205}}
  const comparisonPhotosSection=async(beforePhotos,afterPhotos)=>{const pairs=Object.keys(reportPhotoViews).map(view=>[(beforePhotos||[]).find(photo=>photo.view===view),(afterPhotos||[]).find(photo=>photo.view===view),view]).filter(([before,after])=>before&&after);if(!pairs.length)return;title('Comparação postural - antes e depois');for(const [before,after,view] of pairs){ensure(224);page.drawText(reportPhotoViews[view],{x:50,y,size:11,font:bold,color:rgb(.15,.23,.42)});y-=18;for(const [photo,column,label] of [[before,0,'Avaliação anterior'],[after,1,'Reavaliação atual']]){const x=50+column*250;try{const response=await api.get(photo.url,{responseType:'arraybuffer'}),image=await embedPhoto(pdf,response,photo.mimeType),dimensions=image.scaleToFit(220,175);page.drawImage(image,{x:x+(220-dimensions.width)/2,y:y-dimensions.height,width:dimensions.width,height:dimensions.height});page.drawText(label,{x,y:y-187,size:8,font:bold,color:rgb(.44,.48,.55)})}catch(error){page.drawText(`${label}: imagem indisponível`,{x,y:y-24,size:8,font:regular,color:rgb(.44,.48,.55)})}}y-=205}}
*/
  const kg=(value)=>Number(value).toLocaleString('pt-BR',{maximumFractionDigits:2})
  const drawEvolutionCard=(exercise)=>{
    const summary=evolutionSummary(exercise.points),recorded=exercise.points.filter(point=>Number.isFinite(point.weight))
    if(!summary||!recorded.length)return
    ensure(139)
    const cardTop=y,cardBottom=y-126,left=44,right=551
    page.drawRectangle({x:left,y:cardBottom,width:right-left,height:126,color:rgb(.985,.987,.996),borderColor:rgb(.89,.90,.95),borderWidth:1})
    const labelLines=wrap(exercise.label,bold,11,215)
    const visibleLabel=labelLines.slice(0,2)
    if(labelLines.length>2){while(bold.widthOfTextAtSize(visibleLabel[1]+'...',11)>215)visibleLabel[1]=visibleLabel[1].slice(0,-1);visibleLabel[1]+='...'}
    visibleLabel.forEach((line,index)=>page.drawText(line,{x:58,y:cardTop-17-index*13,size:11,font:bold,color:rgb(.09,.13,.23)}))
    const metrics=[['INICIAL',summary.initial],['ATUAL',summary.current],['MAIOR',summary.peak],['EVOLUÇÃO',summary.change]]
    metrics.forEach(([label,value],index)=>{const x=286+index*65;page.drawText(label,{x,y:cardTop-17,size:5.7,font:bold,color:rgb(.45,.48,.58)});page.drawText(`${value>0&&label==='EVOLUÇÃO'?'+':''}${kg(value)} kg`,{x,y:cardTop-29,size:7.7,font:bold,color:value>0&&label==='EVOLUÇÃO'?rgb(.09,.52,.32):value<0&&label==='EVOLUÇÃO'?rgb(.72,.14,.12):rgb(.12,.16,.25)})})
    const weights=recorded.map(point=>point.weight),rawMin=Math.min(...weights),rawMax=Math.max(...weights),padding=Math.max((rawMax-rawMin)*.18,rawMax*.08,1),min=Math.max(0,rawMin-padding),max=rawMax+padding,range=Math.max(1,max-min)
    const plotLeft=67,plotRight=529,plotBottom=cardBottom+25,plotTop=cardTop-47,x=index=>plotLeft+index*((plotRight-plotLeft)/5),pointY=value=>plotBottom+((value-min)/range)*(plotTop-plotBottom)
    ;[0,.5,1].forEach(ratio=>{const lineY=plotBottom+ratio*(plotTop-plotBottom);page.drawLine({start:{x:plotLeft,y:lineY},end:{x:plotRight,y:lineY},thickness:.6,color:rgb(.88,.89,.93)})})
    exercise.points.forEach((point,index)=>{const pointX=x(index);page.drawText(`S${point.weekNumber}`,{x:pointX-5,y:cardBottom+9,size:6.5,font:bold,color:rgb(.35,.39,.49)});if(point.weight===null){page.drawCircle({x:pointX,y:plotBottom,size:2.2,color:rgb(.86,.87,.91)});return}const pointPosition={x:pointX,y:pointY(point.weight)},previous=exercise.points.slice(0,index).reverse().find(item=>item.weight!==null);if(previous){const previousIndex=exercise.points.indexOf(previous);page.drawLine({start:{x:x(previousIndex),y:pointY(previous.weight)},end:pointPosition,thickness:2.3,color:officialBlue})}page.drawCircle({...pointPosition,size:4.4,color:rgb(1,1,1),borderColor:officialBlue,borderWidth:2.2});page.drawText(`${kg(point.weight)} kg`,{x:pointX-12,y:pointPosition.y+8,size:6.6,font:bold,color:rgb(1/255,21/255,92/255)})})
    y=cardBottom-12
    if(labelLines.length>2)row('Exercício',exercise.label)
  }
  const evolutionSection=()=>{
    const validWeeks=Array.isArray(weeks)?weeks.filter(week=>week&&Number.isInteger(Number(week.weekNumber))&&Number(week.weekNumber)>=1&&Number(week.weekNumber)<=6).map(week=>({...week,weekNumber:Number(week.weekNumber),exercises:(Array.isArray(week.exercises)?week.exercises:[]).filter(exercise=>exercise&&typeof exercise.exerciseName==='string').map(exercise=>({...exercise,weight:exercise.weight===0?'0':exercise.weight}))})):[]
    const trainingNumbers=[...new Set(validWeeks.map(week=>week.trainingNumber||1))].sort((a,b)=>a-b)
    const trainings=trainingNumbers.map(trainingNumber=>({trainingNumber,exercises:buildExerciseEvolution(validWeeks.filter(week=>(week.trainingNumber||1)===trainingNumber))})).filter(training=>training.exercises.length)
    addPage()
    page.drawText('EVOLUÇÃO DE CARGAS',{x:44,y,size:18,font:bold,color:rgb(.09,.13,.23)});y-=22
    page.drawText('Maior carga registrada por exercício em cada semana do programa.',{x:44,y,size:9,font:regular,color:rgb(.44,.48,.55)});y-=27
    if(!trackingAvailable){row('Acompanhamento','Evolução de cargas temporariamente indisponível. Gere novamente após atualizar os dados.');return}
    if(!trainings.length){page.drawRectangle({x:44,y:y-92,width:507,height:92,color:rgb(.97,.97,.99),borderColor:rgb(.88,.89,.93),borderWidth:1});page.drawText('Nenhuma carga semanal registrada para esta aluna.',{x:64,y:y-38,size:11,font:bold,color:rgb(.22,.25,.34)});page.drawText('Os gráficos aparecerão automaticamente quando houver cargas no acompanhamento.',{x:64,y:y-57,size:8.5,font:regular,color:rgb(.44,.48,.55)});y-=112;return}
    trainings.forEach(training=>{ensure(165);page.drawRectangle({x:44,y:y-3,width:4,height:18,color:officialBlue});page.drawText(`Treino ${String(training.trainingNumber).padStart(2,'0')} - ciclo de 6 semanas`,{x:56,y,size:12,font:bold,color:rgb(.15,.23,.42)});y-=25;training.exercises.forEach(drawEvolutionCard)})
  }
  page.drawText(cycle.sequence?`Reavaliação ${cycle.sequence}`:'Avaliação inicial',{x:44,y,size:19,font:bold,color:rgb(.09,.13,.23)});y-=31
  const nameLines=wrap(student?.name||'Aluna',bold,15,477)
  const nameHeight=37+nameLines.length*18
  page.drawRectangle({x:44,y:y-nameHeight,width:507,height:nameHeight,color:rgb(.965,.975,1),borderColor:rgb(.84,.89,1),borderWidth:1})
  page.drawRectangle({x:44,y:y-nameHeight,width:5,height:nameHeight,color:officialBlue})
  page.drawText('ALUNA',{x:60,y:y-18,size:7,font:bold,color:officialBlue})
  nameLines.forEach((line,index)=>page.drawText(line,{x:58,y:y-39-index*18,size:15,font:bold,color:rgb(.09,.13,.23)}))
  y-=nameHeight+19
  row('Data da avaliação',formatDate(cycle.completedAt||cycle.startedAt||cycle.createdAt))
  const bodyRows=Object.entries(labels).filter(([key])=>cycle.bodyAssessment&&hasValue(cycle.bodyAssessment[key]))
  if(bodyRows.length){title('Medidas corporais',bodyRows.length*19);bodyRows.forEach(([key,label])=>row(label,cycle.bodyAssessment[key]))}
  const completedStrength=strengthExercises.filter(([key])=>hasValue(cycle.strengthTest?.[key]?.loadKg)||hasValue(cycle.strengthTest?.[key]?.repetitions)||cycle.strengthResults?.exercises?.[key])
  if(completedStrength.length){title('Teste de força - fórmula de Epley',48)
  row('Entenda sua classificação', classificationExplanation)
  row('Referência', 'Peso corporal da avaliação correspondente. Faixas não definidas permanecem sem classificação.')
  for (const [key, label] of completedStrength) {
    title(label,62)
    row('Carga (kg)', cycle.strengthTest?.[key]?.loadKg)
    row('Repetições', cycle.strengthTest?.[key]?.repetitions)
    strengthRows(cycle, key).forEach(([name, value]) => row(name, value))
  }}
  const resistance = resistanceResults(cycle)
  if([resistance.pushUps,resistance.plankSeconds,resistance.abdominalReps].some(hasValue)){title('Resistência de força',62);row('Flexões até a falha', resistance.pushUps);row('Prancha até a falha (segundos)', resistance.plankSeconds);row('Abdominal em 1 minuto', resistance.abdominalReps)}
  const cardio=cycle.enduranceTest||{}
  if([cardio.modality,cardio.distanceMeters,cardio.vamKmh,cardio.vo2Max].some(hasValue)){title('Teste cardiorrespiratório',78);row('Modalidade', cardio.modality);row('Distância percorrida (metros)', cardio.distanceMeters);row('VAM (km/h)', cardio.vamKmh);row('VO2 máximo (mL/kg/min)', cardio.vo2Max)}
  if(previous){
    title('Avaliação anterior x atual')
    row('Ciclos', `${cycleLabel(previous)} -> ${cycleLabel(cycle)}`)
    row('Evolução', 'Diferença e percentual calculados sobre o 1RM anterior.')
    for (const [key, label] of strengthExercises) {
      title(label)
      strengthRows(cycle, key, previous).forEach(([name, value]) => row(name, value))
    }
    title('Medidas corporais - comparação')
    Object.entries(labels).filter(([key])=>cycle.bodyAssessment&&key in cycle.bodyAssessment).forEach(([key,label])=>row(label,`${safe(previous.bodyAssessment?.[key])} -> ${safe(cycle.bodyAssessment?.[key])}`))
    const previousResistance = resistanceResults(previous)
    title('Resistência de força - comparação')
    ;[['pushUps','Flexões'],['plankSeconds','Prancha (s)'],['abdominalReps','Abdominal']].forEach(([key,label])=>row(label,`${safe(previousResistance[key])} -> ${safe(resistance[key])}`))
    row('VAM (km/h)', `${safe(previous.enduranceTest?.vamKmh)} -> ${safe(cycle.enduranceTest?.vamKmh)}`)
  }
  if(hasValue(cycle.professionalDiagnosis)){title('Diagnóstico e parecer profissional',45);paragraph(cycle.professionalDiagnosis)}
  if(professional)evolutionSection()
  if(previous)await comparisonPhotosSection(previous.photos,cycle.photos)
  else await photosSection(cycle.photos,'Registro postural - frente e costas')
  let brandMark=null
  const logoController=new AbortController(),logoTimer=setTimeout(()=>logoController.abort(),8000)
  try{const response=await fetch('/brand-mark-official.png',{signal:logoController.signal});if(!response.ok)throw new Error('Logo indisponível');const bytes=new Uint8Array(await response.arrayBuffer()),logo=await pdf.embedPng(bytes);brandMark={logo,dimensions:logo.scaleToFit(48,48)}}catch{}finally{clearTimeout(logoTimer)}
  const pages=pdf.getPages();pages.forEach((item,index)=>{item.drawRectangle({x:0,y:765,width:595.28,height:77,color:officialNavy});item.drawRectangle({x:565,y:765,width:30,height:77,color:rgb(1/255,21/255,92/255)});item.drawRectangle({x:590,y:765,width:5,height:77,color:officialBlue});item.drawText('BRUNA AFFONSO',{x:44,y:807,size:17,font:bold,color:rgb(1,1,1)});item.drawText(professional?'Relatório profissional de avaliação':'Meu relatório de evolução',{x:44,y:789,size:9,font:regular,color:rgb(.86,.90,1)});if(brandMark)item.drawImage(brandMark.logo,{x:491,y:779,width:brandMark.dimensions.width,height:brandMark.dimensions.height});item.drawLine({start:{x:44,y:36},end:{x:551,y:36},thickness:.7,color:rgb(.88,.90,.94)});item.drawText(`Documento privado - página ${index+1} de ${pages.length}`,{x:44,y:20,size:8,font:regular,color:rgb(.44,.48,.55)})})
  const bytes=await pdf.save()
  const blob=await validatePdfBlob(new Blob([bytes],{type:'application/pdf'}))
  const filename=pdfFilename(`${cycle.sequence?`reavaliacao-${cycle.sequence}`:'avaliacao-inicial'}-${student?.name||'aluna'}`)
  return { blob, filename, unavailablePhotos }
}
