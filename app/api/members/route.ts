import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { normalizeMxPhone } from '@/lib/phone'

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization')
    const expectedSecret = process.env.AURA_WEBHOOK_SECRET

    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

    const adminClient = createClient(supabaseUrl, serviceRoleKey)

    const body = await request.json()
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    const email = typeof body?.email === 'string' ? body.email.trim() : null
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : null
    const phone = normalizeMxPhone(rawPhone)
    const business = typeof body?.business === 'string' ? body.business.trim() : null
    const plan = typeof body?.plan === 'string' ? body.plan.trim() : null
    const gymId = typeof body?.gym_id === 'string' && body.gym_id ? body.gym_id : null
    const status = body?.status === 'inactive' ? 'inactive' : 'active'
    // Solo integraciones de pago envían force_status para cambiar el estado de un miembro existente.
    const forceStatus = body?.force_status === true && typeof body?.status === 'string'

    if (rawPhone && !phone) {
      return NextResponse.json({ error: 'Teléfono inválido: se requieren al menos 10 dígitos.' }, { status: 400 })
    }

    if (!name || (!email && !phone)) {
      return NextResponse.json(
        { error: 'Se requiere name y al menos email o phone.' },
        { status: 400 }
      )
    }

    // Sin teléfono no hay llave de upsert: alta directa.
    if (!phone) {
      const { data, error } = await adminClient
        .from('members')
        .insert([{ name, email, business, plan, status, gym_id: gymId }])
        .select()
        .single()

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ ok: true, member: data }, { status: 201 })
    }

    let existingQuery = adminClient.from('members').select('id').eq('phone', phone)
    existingQuery = gymId ? existingQuery.eq('gym_id', gymId) : existingQuery.is('gym_id', null)
    const { data: existing, error: existingError } = await existingQuery.maybeSingle()

    if (existingError) {
      return NextResponse.json({ error: existingError.message }, { status: 500 })
    }

    // Upsert sobre el índice único (gym_id, phone) NULLS NOT DISTINCT: nunca duplica filas.
    // En registros existentes el estado solo cambia con force_status.
    const { data, error } = await adminClient
      .from('members')
      .upsert(
        {
          gym_id: gymId,
          phone,
          name,
          ...(email ? { email } : {}),
          ...(business ? { business } : {}),
          ...(plan ? { plan } : {}),
          ...(!existing || forceStatus ? { status } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'gym_id,phone' }
      )
      .select()
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return existing
      ? NextResponse.json({ ok: true, updated: true, member: data }, { status: 200 })
      : NextResponse.json({ ok: true, member: data }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'JSON inválido en la petición' }, { status: 400 })
  }
}
