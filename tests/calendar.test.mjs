import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarEvent} from '../netlify/lib/calendar.mjs'

test('calendarEvent keeps the wedding event payload shape',()=>{
  const event=calendarEvent({kind:'event',title:'피팅',date:'2027-01-10',category:'피팅',person:'신부',memo:'강남'})
  assert.equal(event.title,'[신부] 피팅')
  assert.equal(event.description,'피팅\n피팅\n강남')
  assert.equal(event.time.start_at,'2027-01-10T00:00:00Z')
  assert.equal(event.time.end_at,'2027-01-11T00:00:00Z')
  assert.equal(event.time.all_day,true)
  assert.equal(event.time.time_zone,'Asia/Seoul')
  const range=calendarEvent({kind:'event',title:'신혼여행',date:'2027-02-01',endDate:'2027-02-07',category:'신혼여행',person:'',memo:''})
  assert.equal(range.title,'[함께] 신혼여행')
  assert.equal(range.time.end_at,'2027-02-08T00:00:00Z')
})

test('calendarEvent maps honeymoon itinerary stops',()=>{
  const stop=calendarEvent({kind:'trip',category:'일정',title:'나리타 공항',date:'2027-02-01',time:'09:30',place:'나리타 공항',transport:'KE901 인천→나리타',person:'',memo:'체크인'})
  assert.equal(stop.title,'[함께] 09:30 나리타 공항')
  assert.equal(stop.description,'신혼여행 일정\n09:30\n📍 나리타 공항\n체크인\n↳ 이동 · KE901 인천→나리타')
  assert.equal(stop.time.start_at,'2027-02-01T00:00:00Z')
  assert.equal(stop.time.end_at,'2027-02-02T00:00:00Z')
  assert.equal(stop.time.all_day,true)
  const undated=calendarEvent({kind:'trip',category:'일정',title:'숙소 체크อิน',date:'2027-02-03',person:''})
  assert.equal(undated.title,'[함께] 숙소 체크อิน')
  assert.equal(undated.description,'신혼여행 일정')
})

test('calendarEvent truncates long titles like before',()=>{
  const long=calendarEvent({kind:'trip',category:'일정',title:'가'.repeat(60),date:'2027-02-01',time:'09:30',person:''})
  assert.equal(Array.from(long.title).length,50)
  assert.ok(long.title.startsWith('[함께] 09:30 '))
})