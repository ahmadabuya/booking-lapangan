/* =========================================================
   ARENABOOKING — RIWAYAT, NOTIFIKASI, DAN BUKTI DP
   Muat setelah app.js.
   ========================================================= */

const arenaHistoryKey = 'arena-booking-history-v1';

let arenaHistory = [];
let arenaHistoryRefreshing = false;
let arenaHistoryView = 0;

const arenaDPLabels = {
  PENDING: 'Menunggu verifikasi',
  APPROVED: 'DP diterima',
  REJECTED: 'DP ditolak'
};

try {
  const parsed = JSON.parse(
    localStorage.getItem(arenaHistoryKey) || '[]'
  );

  if (Array.isArray(parsed)) {
    arenaHistory = parsed
      .filter(item =>
        item &&
        typeof item.id === 'string' &&
        /^[a-zA-Z0-9-]{20,80}$/.test(item.id)
      )
      .slice(0, 50);
  }
} catch {
  arenaHistory = [];
}

function persistArenaHistory() {
  try {
    localStorage.setItem(
      arenaHistoryKey,
      JSON.stringify(arenaHistory)
    );
  } catch {
    // Pemesan masih dapat menggunakan kode booking.
  }
}

function bookingSignature(booking) {
  return [
    booking.status,
    booking.reviewNote || '',
    booking.dp?.id || '',
    booking.dp?.status || '',
    booking.dp?.note || ''
  ].join('|');
}

function rememberArenaBooking(booking) {
  let item = arenaHistory.find(
    entry => entry.id === booking.id
  );

  if (!item) {
    item = {
      id: booking.id,
      signature: '',
      unread: true
    };

    arenaHistory.unshift(item);
    arenaHistory = arenaHistory.slice(0, 50);
  }

  persistArenaHistory();
  updateArenaNotification();
}

function updateArenaNotification() {
  const count = arenaHistory
    .filter(item => item.unread).length;

  arenaHistoryButton.textContent =
    'Notifikasi & Riwayat' +
    (count ? ' (' + count + ')' : '');
}

function applyHistoryUpdates(records) {
  for (const booking of records) {
    const local = arenaHistory.find(
      item => item.id === booking.id
    );

    if (!local) continue;

    const signature = bookingSignature(booking);

    if (signature !== local.signature) {
      local.signature = signature;
      local.unread = true;
    }
  }

  persistArenaHistory();
  updateArenaNotification();
}

async function fetchArenaHistory() {
  if (!arenaHistory.length) return [];

  const records = await api('history', {
    ids: arenaHistory.map(item => item.id)
  });

  applyHistoryUpdates(records);

  return records;
}

function depositDetails(container, booking) {
  const box = E('div', '', 'depositSummary');

  if (booking.dp) {
    box.append(
      E('p', 'Nominal DP · ' + money(booking.dp.amount)),
      E(
        'p',
        'Status DP · ' +
        arenaDPLabels[booking.dp.status]
      )
    );

    if (booking.dp.note) {
      box.append(E('p', booking.dp.note));
    }
  } else {
    box.append(E('p', 'Bukti DP belum dikirim.'));
  }

  box.append(E(
    'strong',
    'Sisa pembayaran · ' +
    money(booking.remaining ?? booking.total)
  ));

  if (booking.status === 'CANCELLED') {
    box.append(E(
      'p',
      'Jika ada dana yang telah dibayar, ' +
      'hubungi pengelola untuk penyelesaiannya.',
      'hint'
    ));
  }

  container.append(box);
}

const originalArenaShowReceipt = showReceipt;

showReceipt = function (booking) {
  arenaHistoryView++;
  rememberArenaBooking(booking);

  originalArenaShowReceipt(booking);

  $('modalBody').append(button(
    'Upload Bukti DP',
    () => openArenaDeposit(booking.id)
  ));
};

checkStatus = async function (id) {
  const view = ++arenaHistoryView;
  const body = modal('Status Booking');

  body.append(E('p', 'Memuat booking…'));

  try {
    const booking = await api('status', { id });

    if (
      view !== arenaHistoryView ||
      !$('modal').open
    ) return;

    rememberArenaBooking(booking);

    body.replaceChildren();
    receiptDetails(body, booking);
    depositDetails(body, booking);

    body.append(E(
      'p',
      'Kode booking · ' + booking.id,
      'hint'
    ));

    if (
      ['PENDING', 'CONFIRMED']
        .includes(booking.status)
    ) {
      body.append(button(
        'Upload / Lihat DP',
        () => openArenaDeposit(id)
      ));
    }
  } catch (error) {
    if (view === arenaHistoryView) {
      body.replaceChildren(
        E('p', error.message, 'error')
      );
    }
  }
};

const arenaHistoryButton = button(
  'Notifikasi & Riwayat',
  openArenaHistory
);

arenaHistoryButton.id = 'arenaHistoryButton';

document.querySelector('nav .actions')
  .prepend(arenaHistoryButton);

const arenaDPAdminButton = button(
  'Verifikasi DP',
  openArenaDPAdmin
);

arenaDPAdminButton.id = 'arenaDPAdminButton';
arenaDPAdminButton.hidden = !token;

document.querySelector('nav .actions')
  .append(arenaDPAdminButton);

async function openArenaHistory() {
  const view = ++arenaHistoryView;
  const body = modal('Notifikasi & Riwayat Booking');

  if (!arenaHistory.length) {
    body.append(E(
      'p',
      'Belum ada riwayat pada browser ini. ' +
      'Gunakan Cek Booking untuk menambahkan ' +
      'pesanan yang sudah memiliki kode.'
    ));
    return;
  }

  body.append(E('p', 'Memuat riwayat…'));

  try {
    const records = await fetchArenaHistory();

    if (
      view !== arenaHistoryView ||
      !$('modal').open
    ) return;

    body.replaceChildren();

    if (!records.length) {
      body.append(E('p', 'Booking belum ditemukan.'));
    }

    for (const booking of records) {
      const section = E(
        'section', '', 'bookingItem'
      );

      receiptDetails(section, booking);
      depositDetails(section, booking);

      section.append(E(
        'p',
        'Kode booking · ' + booking.id,
        'hint'
      ));

      if (
        ['PENDING', 'CONFIRMED']
          .includes(booking.status)
      ) {
        section.append(button(
          'Upload / Lihat DP',
          () => openArenaDeposit(booking.id)
        ));
      }

      body.append(section);

      const local = arenaHistory.find(
        item => item.id === booking.id
      );

      if (local) local.unread = false;
    }

    persistArenaHistory();
    updateArenaNotification();
  } catch (error) {
    if (view === arenaHistoryView) {
      body.replaceChildren(
        E('p', error.message, 'error')
      );
    }
  }
}

async function compressArenaProof(file) {
  if (
    !file ||
    file.size > 5 * 1024 * 1024 ||
    !['image/jpeg', 'image/png', 'image/webp']
      .includes(file.type)
  ) {
    throw new Error(
      'Gunakan JPG, PNG, atau WebP maksimal 5 MB.'
    );
  }

  let image;

  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('Gambar tidak dapat dibuka.');
  }

  try {
    const canvas = document.createElement('canvas');

    for (const width of [
      1000, 800, 650, 500, 400, 300
    ]) {
      const scale = Math.min(
        1, width / image.width
      );

      canvas.width = Math.max(
        1, Math.round(image.width * scale)
      );

      canvas.height = Math.max(
        1, Math.round(image.height * scale)
      );

      const context = canvas.getContext('2d');

      context.fillStyle = '#ffffff';
      context.fillRect(
        0, 0, canvas.width, canvas.height
      );

      context.drawImage(
        image,
        0, 0,
        canvas.width, canvas.height
      );

      const encoded = canvas.toDataURL(
        'image/jpeg', 0.75
      );

      if (encoded.length <= 30000) {
        return encoded;
      }
    }

    throw new Error(
      'Bukti terlalu besar setelah dikompresi. ' +
      'Gunakan gambar yang lebih sederhana.'
    );
  } finally {
    image.close();
  }
}

async function openArenaDeposit(id) {
  const view = ++arenaHistoryView;
  const body = modal('Bukti DP Booking');

  body.append(E('p', 'Memuat booking…'));

  try {
    const booking = await api('status', { id });

    if (
      view !== arenaHistoryView ||
      !$('modal').open
    ) return;

    body.replaceChildren();

    receiptDetails(body, booking);
    depositDetails(body, booking);

    if (
      !['PENDING', 'CONFIRMED']
        .includes(booking.status)
    ) return;

    if (
      booking.dp &&
      ['PENDING', 'APPROVED']
        .includes(booking.dp.status)
    ) return;

    const form = E('form');

    const amount = field(
      form,
      'amount',
      'Nominal DP (Rp)',
      'number'
    );

    amount.min = 1;
    amount.max = booking.total;
    amount.step = 1;

    const paymentDate = field(
      form,
      'date',
      'Tanggal pembayaran',
      'date',
      today()
    );

    paymentDate.max = today();

    const proof = field(
      form,
      'proof',
      'Bukti DP (maksimal 5 MB)',
      'file'
    );

    proof.accept =
      'image/jpeg,image/png,image/webp';

    const preview = E('img');
    preview.className = 'depositPreview';
    preview.hidden = true;
    preview.alt = 'Pratinjau bukti DP';

    const error = E('p', '', 'error');
    const submit = E('button', 'Kirim Bukti DP');

    let preparedProof = '';
    let imageVersion = 0;

    proof.onchange = async () => {
      const version = ++imageVersion;

      preparedProof = '';
      preview.hidden = true;
      error.textContent = '';

      if (!proof.files[0]) return;

      try {
        const encoded = await compressArenaProof(
          proof.files[0]
        );

        if (version !== imageVersion) return;

        preparedProof = encoded;
        preview.src = encoded;
        preview.hidden = false;
      } catch (failure) {
        if (version === imageVersion) {
          error.textContent = failure.message;
        }
      }
    };

    form.append(
      preview,
      E(
        'p',
        'Pastikan nominal dan detail bukti ' +
        'tetap terbaca pada pratinjau.',
        'hint'
      ),
      error,
      submit
    );

    body.append(form);

    const dpId = crypto.randomUUID();
    let sending = false;

    form.onsubmit = async event => {
      event.preventDefault();

      if (sending) return;

      if (!preparedProof) {
        error.textContent =
          'Pilih bukti dan tunggu pratinjau muncul.';
        return;
      }

      sending = true;
      submit.disabled = true;
      error.textContent = '';

      try {
        await api('dpSubmit', {
          id,
          dpId,
          amount: Number(amount.value),
          date: paymentDate.value,
          proof: preparedProof
        });

        rememberArenaBooking(booking);

        await fetchArenaHistory();

        if (view === arenaHistoryView) {
          await openArenaDeposit(id);
        }
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        sending = false;
        submit.disabled = false;
      }
    };
  } catch (error) {
    if (view === arenaHistoryView) {
      body.replaceChildren(
        E('p', error.message, 'error')
      );
    }
  }
}

async function openArenaDPAdmin() {
  if (!token) {
    await admin();
    return;
  }

  const view = ++arenaHistoryView;
  const body = modal('Verifikasi DP Penyewa');

  body.append(E('p', 'Memuat pengajuan DP…'));

  try {
    const bookings = await api('list');

    if (
      view !== arenaHistoryView ||
      !$('modal').open
    ) return;

    const deposits = bookings.filter(
      booking => booking.dp
    );

    body.replaceChildren();

    if (!deposits.length) {
      body.append(E('p', 'Belum ada bukti DP.'));
      return;
    }

    for (const booking of deposits) {
      const section = E(
        'section', '', 'bookingItem'
      );

      section.append(
        E('h3', booking.name),
        E('p', booking.phone)
      );

      receiptDetails(section, booking);
      depositDetails(section, booking);

      const image = E('img');

      image.className = 'depositPreview';
      image.alt = 'Bukti DP ' + booking.name;
      image.hidden = true;

      section.append(button(
        'Lihat Bukti DP',
        async () => {
          try {
            const result = await api('dpProof', {
              id: booking.id
            });

            image.src = result.proof;
            image.hidden = false;
          } catch (error) {
            section.append(E(
              'p', error.message, 'error'
            ));
          }
        }
      ));

      section.append(image);

      if (booking.dp.status === 'PENDING') {
        const note = E('input');

        note.placeholder =
          'Catatan / alasan penolakan';

        note.maxLength = 300;
        note.setAttribute(
          'aria-label', 'Catatan verifikasi DP'
        );

        section.append(note);

        const actions = E(
          'div', '', 'actions'
        );

        let reviewing = false;

        async function review(status) {
          if (reviewing) return;

          if (
            status === 'REJECTED' &&
            !note.value.trim()
          ) {
            section.append(E(
              'p',
              'Isi alasan penolakan.',
              'error'
            ));
            return;
          }

          const confirmed = confirm(
            status === 'APPROVED'
              ? 'Dana DP sudah diperiksa dan diterima?'
              : 'Tolak bukti DP ini?'
          );

          if (!confirmed) return;

          reviewing = true;

          actions.querySelectorAll('button')
            .forEach(element => {
              element.disabled = true;
            });

          try {
            await api('dpReview', {
              id: booking.id,
              dpId: booking.dp.id,
              status,
              note: note.value
            });

            if (view === arenaHistoryView) {
              await openArenaDPAdmin();
            }
          } catch (error) {
            section.append(E(
              'p', error.message, 'error'
            ));
          } finally {
            reviewing = false;

            actions.querySelectorAll('button')
              .forEach(element => {
                element.disabled = false;
              });
          }
        }

        actions.append(
          button(
            'Terima DP',
            () => review('APPROVED')
          ),
          button(
            'Tolak DP',
            () => review('REJECTED')
          )
        );

        section.append(actions);
      }

      body.append(section);
    }
  } catch (error) {
    if (view === arenaHistoryView) {
      body.replaceChildren(
        E('p', error.message, 'error')
      );
    }
  }
}

$('modal').addEventListener('close', () => {
  arenaHistoryView++;
});

updateArenaNotification();

fetchArenaHistory().catch(() => {});

setInterval(async () => {
  arenaDPAdminButton.hidden = !token;

  if (
    document.hidden ||
    arenaHistoryRefreshing ||
    !arenaHistory.length
  ) return;

  arenaHistoryRefreshing = true;

  try {
    await fetchArenaHistory();
  } catch {
    // Dicoba lagi pada pemeriksaan berikutnya.
  } finally {
    arenaHistoryRefreshing = false;
  }
}, 60000);

// Menyesuaikan tombol pengelola setelah login/keluar.
setInterval(() => {
  arenaDPAdminButton.hidden = !token;
}, 1000);