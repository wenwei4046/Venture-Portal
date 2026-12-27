var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/dayjs/dayjs.min.js
var require_dayjs_min = __commonJS({
  "node_modules/dayjs/dayjs.min.js"(exports, module) {
    "use strict";
    !(function(t, e) {
      "object" == typeof exports && "undefined" != typeof module ? module.exports = e() : "function" == typeof define && define.amd ? define(e) : (t = "undefined" != typeof globalThis ? globalThis : t || self).dayjs = e();
    })(exports, (function() {
      "use strict";
      var t = 1e3, e = 6e4, n2 = 36e5, r = "millisecond", i = "second", s = "minute", u = "hour", a = "day", o = "week", c = "month", f = "quarter", h = "year", d = "date", l = "Invalid Date", $ = /^(\d{4})[-/]?(\d{1,2})?[-/]?(\d{0,2})[Tt\s]*(\d{1,2})?:?(\d{1,2})?:?(\d{1,2})?[.:]?(\d+)?$/, y = /\[([^\]]+)]|Y{1,4}|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g, M = { name: "en", weekdays: "Sunday_Monday_Tuesday_Wednesday_Thursday_Friday_Saturday".split("_"), months: "January_February_March_April_May_June_July_August_September_October_November_December".split("_"), ordinal: function(t2) {
        var e2 = ["th", "st", "nd", "rd"], n3 = t2 % 100;
        return "[" + t2 + (e2[(n3 - 20) % 10] || e2[n3] || e2[0]) + "]";
      } }, m = function(t2, e2, n3) {
        var r2 = String(t2);
        return !r2 || r2.length >= e2 ? t2 : "" + Array(e2 + 1 - r2.length).join(n3) + t2;
      }, v = { s: m, z: function(t2) {
        var e2 = -t2.utcOffset(), n3 = Math.abs(e2), r2 = Math.floor(n3 / 60), i2 = n3 % 60;
        return (e2 <= 0 ? "+" : "-") + m(r2, 2, "0") + ":" + m(i2, 2, "0");
      }, m: function t2(e2, n3) {
        if (e2.date() < n3.date()) return -t2(n3, e2);
        var r2 = 12 * (n3.year() - e2.year()) + (n3.month() - e2.month()), i2 = e2.clone().add(r2, c), s2 = n3 - i2 < 0, u2 = e2.clone().add(r2 + (s2 ? -1 : 1), c);
        return +(-(r2 + (n3 - i2) / (s2 ? i2 - u2 : u2 - i2)) || 0);
      }, a: function(t2) {
        return t2 < 0 ? Math.ceil(t2) || 0 : Math.floor(t2);
      }, p: function(t2) {
        return { M: c, y: h, w: o, d: a, D: d, h: u, m: s, s: i, ms: r, Q: f }[t2] || String(t2 || "").toLowerCase().replace(/s$/, "");
      }, u: function(t2) {
        return void 0 === t2;
      } }, g = "en", D = {};
      D[g] = M;
      var p = "$isDayjsObject", S = function(t2) {
        return t2 instanceof _ || !(!t2 || !t2[p]);
      }, w = function t2(e2, n3, r2) {
        var i2;
        if (!e2) return g;
        if ("string" == typeof e2) {
          var s2 = e2.toLowerCase();
          D[s2] && (i2 = s2), n3 && (D[s2] = n3, i2 = s2);
          var u2 = e2.split("-");
          if (!i2 && u2.length > 1) return t2(u2[0]);
        } else {
          var a2 = e2.name;
          D[a2] = e2, i2 = a2;
        }
        return !r2 && i2 && (g = i2), i2 || !r2 && g;
      }, O = function(t2, e2) {
        if (S(t2)) return t2.clone();
        var n3 = "object" == typeof e2 ? e2 : {};
        return n3.date = t2, n3.args = arguments, new _(n3);
      }, b = v;
      b.l = w, b.i = S, b.w = function(t2, e2) {
        return O(t2, { locale: e2.$L, utc: e2.$u, x: e2.$x, $offset: e2.$offset });
      };
      var _ = (function() {
        function M2(t2) {
          this.$L = w(t2.locale, null, true), this.parse(t2), this.$x = this.$x || t2.x || {}, this[p] = true;
        }
        var m2 = M2.prototype;
        return m2.parse = function(t2) {
          this.$d = (function(t3) {
            var e2 = t3.date, n3 = t3.utc;
            if (null === e2) return /* @__PURE__ */ new Date(NaN);
            if (b.u(e2)) return /* @__PURE__ */ new Date();
            if (e2 instanceof Date) return new Date(e2);
            if ("string" == typeof e2 && !/Z$/i.test(e2)) {
              var r2 = e2.match($);
              if (r2) {
                var i2 = r2[2] - 1 || 0, s2 = (r2[7] || "0").substring(0, 3);
                return n3 ? new Date(Date.UTC(r2[1], i2, r2[3] || 1, r2[4] || 0, r2[5] || 0, r2[6] || 0, s2)) : new Date(r2[1], i2, r2[3] || 1, r2[4] || 0, r2[5] || 0, r2[6] || 0, s2);
              }
            }
            return new Date(e2);
          })(t2), this.init();
        }, m2.init = function() {
          var t2 = this.$d;
          this.$y = t2.getFullYear(), this.$M = t2.getMonth(), this.$D = t2.getDate(), this.$W = t2.getDay(), this.$H = t2.getHours(), this.$m = t2.getMinutes(), this.$s = t2.getSeconds(), this.$ms = t2.getMilliseconds();
        }, m2.$utils = function() {
          return b;
        }, m2.isValid = function() {
          return !(this.$d.toString() === l);
        }, m2.isSame = function(t2, e2) {
          var n3 = O(t2);
          return this.startOf(e2) <= n3 && n3 <= this.endOf(e2);
        }, m2.isAfter = function(t2, e2) {
          return O(t2) < this.startOf(e2);
        }, m2.isBefore = function(t2, e2) {
          return this.endOf(e2) < O(t2);
        }, m2.$g = function(t2, e2, n3) {
          return b.u(t2) ? this[e2] : this.set(n3, t2);
        }, m2.unix = function() {
          return Math.floor(this.valueOf() / 1e3);
        }, m2.valueOf = function() {
          return this.$d.getTime();
        }, m2.startOf = function(t2, e2) {
          var n3 = this, r2 = !!b.u(e2) || e2, f2 = b.p(t2), l2 = function(t3, e3) {
            var i2 = b.w(n3.$u ? Date.UTC(n3.$y, e3, t3) : new Date(n3.$y, e3, t3), n3);
            return r2 ? i2 : i2.endOf(a);
          }, $2 = function(t3, e3) {
            return b.w(n3.toDate()[t3].apply(n3.toDate("s"), (r2 ? [0, 0, 0, 0] : [23, 59, 59, 999]).slice(e3)), n3);
          }, y2 = this.$W, M3 = this.$M, m3 = this.$D, v2 = "set" + (this.$u ? "UTC" : "");
          switch (f2) {
            case h:
              return r2 ? l2(1, 0) : l2(31, 11);
            case c:
              return r2 ? l2(1, M3) : l2(0, M3 + 1);
            case o:
              var g2 = this.$locale().weekStart || 0, D2 = (y2 < g2 ? y2 + 7 : y2) - g2;
              return l2(r2 ? m3 - D2 : m3 + (6 - D2), M3);
            case a:
            case d:
              return $2(v2 + "Hours", 0);
            case u:
              return $2(v2 + "Minutes", 1);
            case s:
              return $2(v2 + "Seconds", 2);
            case i:
              return $2(v2 + "Milliseconds", 3);
            default:
              return this.clone();
          }
        }, m2.endOf = function(t2) {
          return this.startOf(t2, false);
        }, m2.$set = function(t2, e2) {
          var n3, o2 = b.p(t2), f2 = "set" + (this.$u ? "UTC" : ""), l2 = (n3 = {}, n3[a] = f2 + "Date", n3[d] = f2 + "Date", n3[c] = f2 + "Month", n3[h] = f2 + "FullYear", n3[u] = f2 + "Hours", n3[s] = f2 + "Minutes", n3[i] = f2 + "Seconds", n3[r] = f2 + "Milliseconds", n3)[o2], $2 = o2 === a ? this.$D + (e2 - this.$W) : e2;
          if (o2 === c || o2 === h) {
            var y2 = this.clone().set(d, 1);
            y2.$d[l2]($2), y2.init(), this.$d = y2.set(d, Math.min(this.$D, y2.daysInMonth())).$d;
          } else l2 && this.$d[l2]($2);
          return this.init(), this;
        }, m2.set = function(t2, e2) {
          return this.clone().$set(t2, e2);
        }, m2.get = function(t2) {
          return this[b.p(t2)]();
        }, m2.add = function(r2, f2) {
          var d2, l2 = this;
          r2 = Number(r2);
          var $2 = b.p(f2), y2 = function(t2) {
            var e2 = O(l2);
            return b.w(e2.date(e2.date() + Math.round(t2 * r2)), l2);
          };
          if ($2 === c) return this.set(c, this.$M + r2);
          if ($2 === h) return this.set(h, this.$y + r2);
          if ($2 === a) return y2(1);
          if ($2 === o) return y2(7);
          var M3 = (d2 = {}, d2[s] = e, d2[u] = n2, d2[i] = t, d2)[$2] || 1, m3 = this.$d.getTime() + r2 * M3;
          return b.w(m3, this);
        }, m2.subtract = function(t2, e2) {
          return this.add(-1 * t2, e2);
        }, m2.format = function(t2) {
          var e2 = this, n3 = this.$locale();
          if (!this.isValid()) return n3.invalidDate || l;
          var r2 = t2 || "YYYY-MM-DDTHH:mm:ssZ", i2 = b.z(this), s2 = this.$H, u2 = this.$m, a2 = this.$M, o2 = n3.weekdays, c2 = n3.months, f2 = n3.meridiem, h2 = function(t3, n4, i3, s3) {
            return t3 && (t3[n4] || t3(e2, r2)) || i3[n4].slice(0, s3);
          }, d2 = function(t3) {
            return b.s(s2 % 12 || 12, t3, "0");
          }, $2 = f2 || function(t3, e3, n4) {
            var r3 = t3 < 12 ? "AM" : "PM";
            return n4 ? r3.toLowerCase() : r3;
          };
          return r2.replace(y, (function(t3, r3) {
            return r3 || (function(t4) {
              switch (t4) {
                case "YY":
                  return String(e2.$y).slice(-2);
                case "YYYY":
                  return b.s(e2.$y, 4, "0");
                case "M":
                  return a2 + 1;
                case "MM":
                  return b.s(a2 + 1, 2, "0");
                case "MMM":
                  return h2(n3.monthsShort, a2, c2, 3);
                case "MMMM":
                  return h2(c2, a2);
                case "D":
                  return e2.$D;
                case "DD":
                  return b.s(e2.$D, 2, "0");
                case "d":
                  return String(e2.$W);
                case "dd":
                  return h2(n3.weekdaysMin, e2.$W, o2, 2);
                case "ddd":
                  return h2(n3.weekdaysShort, e2.$W, o2, 3);
                case "dddd":
                  return o2[e2.$W];
                case "H":
                  return String(s2);
                case "HH":
                  return b.s(s2, 2, "0");
                case "h":
                  return d2(1);
                case "hh":
                  return d2(2);
                case "a":
                  return $2(s2, u2, true);
                case "A":
                  return $2(s2, u2, false);
                case "m":
                  return String(u2);
                case "mm":
                  return b.s(u2, 2, "0");
                case "s":
                  return String(e2.$s);
                case "ss":
                  return b.s(e2.$s, 2, "0");
                case "SSS":
                  return b.s(e2.$ms, 3, "0");
                case "Z":
                  return i2;
              }
              return null;
            })(t3) || i2.replace(":", "");
          }));
        }, m2.utcOffset = function() {
          return 15 * -Math.round(this.$d.getTimezoneOffset() / 15);
        }, m2.diff = function(r2, d2, l2) {
          var $2, y2 = this, M3 = b.p(d2), m3 = O(r2), v2 = (m3.utcOffset() - this.utcOffset()) * e, g2 = this - m3, D2 = function() {
            return b.m(y2, m3);
          };
          switch (M3) {
            case h:
              $2 = D2() / 12;
              break;
            case c:
              $2 = D2();
              break;
            case f:
              $2 = D2() / 3;
              break;
            case o:
              $2 = (g2 - v2) / 6048e5;
              break;
            case a:
              $2 = (g2 - v2) / 864e5;
              break;
            case u:
              $2 = g2 / n2;
              break;
            case s:
              $2 = g2 / e;
              break;
            case i:
              $2 = g2 / t;
              break;
            default:
              $2 = g2;
          }
          return l2 ? $2 : b.a($2);
        }, m2.daysInMonth = function() {
          return this.endOf(c).$D;
        }, m2.$locale = function() {
          return D[this.$L];
        }, m2.locale = function(t2, e2) {
          if (!t2) return this.$L;
          var n3 = this.clone(), r2 = w(t2, e2, true);
          return r2 && (n3.$L = r2), n3;
        }, m2.clone = function() {
          return b.w(this.$d, this);
        }, m2.toDate = function() {
          return new Date(this.valueOf());
        }, m2.toJSON = function() {
          return this.isValid() ? this.toISOString() : null;
        }, m2.toISOString = function() {
          return this.$d.toISOString();
        }, m2.toString = function() {
          return this.$d.toUTCString();
        }, M2;
      })(), k = _.prototype;
      return O.prototype = k, [["$ms", r], ["$s", i], ["$m", s], ["$H", u], ["$W", a], ["$M", c], ["$y", h], ["$D", d]].forEach((function(t2) {
        k[t2[1]] = function(e2) {
          return this.$g(e2, t2[0], t2[1]);
        };
      })), O.extend = function(t2, e2) {
        return t2.$i || (t2(e2, _, O), t2.$i = true), O;
      }, O.locale = w, O.isDayjs = S, O.unix = function(t2) {
        return O(1e3 * t2);
      }, O.en = D[g], O.Ls = D, O.p = {}, O;
    }));
  }
});

// node_modules/dayjs/plugin/utc.js
var require_utc = __commonJS({
  "node_modules/dayjs/plugin/utc.js"(exports, module) {
    "use strict";
    !(function(t, i) {
      "object" == typeof exports && "undefined" != typeof module ? module.exports = i() : "function" == typeof define && define.amd ? define(i) : (t = "undefined" != typeof globalThis ? globalThis : t || self).dayjs_plugin_utc = i();
    })(exports, (function() {
      "use strict";
      var t = "minute", i = /[+-]\d\d(?::?\d\d)?/g, e = /([+-]|\d\d)/g;
      return function(s, f, n2) {
        var u = f.prototype;
        n2.utc = function(t2) {
          var i2 = { date: t2, utc: true, args: arguments };
          return new f(i2);
        }, u.utc = function(i2) {
          var e2 = n2(this.toDate(), { locale: this.$L, utc: true });
          return i2 ? e2.add(this.utcOffset(), t) : e2;
        }, u.local = function() {
          return n2(this.toDate(), { locale: this.$L, utc: false });
        };
        var r = u.parse;
        u.parse = function(t2) {
          t2.utc && (this.$u = true), this.$utils().u(t2.$offset) || (this.$offset = t2.$offset), r.call(this, t2);
        };
        var o = u.init;
        u.init = function() {
          if (this.$u) {
            var t2 = this.$d;
            this.$y = t2.getUTCFullYear(), this.$M = t2.getUTCMonth(), this.$D = t2.getUTCDate(), this.$W = t2.getUTCDay(), this.$H = t2.getUTCHours(), this.$m = t2.getUTCMinutes(), this.$s = t2.getUTCSeconds(), this.$ms = t2.getUTCMilliseconds();
          } else o.call(this);
        };
        var a = u.utcOffset;
        u.utcOffset = function(s2, f2) {
          var n3 = this.$utils().u;
          if (n3(s2)) return this.$u ? 0 : n3(this.$offset) ? a.call(this) : this.$offset;
          if ("string" == typeof s2 && (s2 = (function(t2) {
            void 0 === t2 && (t2 = "");
            var s3 = t2.match(i);
            if (!s3) return null;
            var f3 = ("" + s3[0]).match(e) || ["-", 0, 0], n4 = f3[0], u3 = 60 * +f3[1] + +f3[2];
            return 0 === u3 ? 0 : "+" === n4 ? u3 : -u3;
          })(s2), null === s2)) return this;
          var u2 = Math.abs(s2) <= 16 ? 60 * s2 : s2;
          if (0 === u2) return this.utc(f2);
          var r2 = this.clone();
          if (f2) return r2.$offset = u2, r2.$u = false, r2;
          var o2 = this.$u ? this.toDate().getTimezoneOffset() : -1 * this.utcOffset();
          return (r2 = this.local().add(u2 + o2, t)).$offset = u2, r2.$x.$localOffset = o2, r2;
        };
        var h = u.format;
        u.format = function(t2) {
          var i2 = t2 || (this.$u ? "YYYY-MM-DDTHH:mm:ss[Z]" : "");
          return h.call(this, i2);
        }, u.valueOf = function() {
          var t2 = this.$utils().u(this.$offset) ? 0 : this.$offset + (this.$x.$localOffset || this.$d.getTimezoneOffset());
          return this.$d.valueOf() - 6e4 * t2;
        }, u.isUTC = function() {
          return !!this.$u;
        }, u.toISOString = function() {
          return this.toDate().toISOString();
        }, u.toString = function() {
          return this.toDate().toUTCString();
        };
        var l = u.toDate;
        u.toDate = function(t2) {
          return "s" === t2 && this.$offset ? n2(this.format("YYYY-MM-DD HH:mm:ss:SSS")).toDate() : l.call(this);
        };
        var c = u.diff;
        u.diff = function(t2, i2, e2) {
          if (t2 && this.$u === t2.$u) return c.call(this, t2, i2, e2);
          var s2 = this.local(), f2 = n2(t2).local();
          return c.call(s2, f2, i2, e2);
        };
      };
    }));
  }
});

// src/test/mkt-sample.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

// src/lib/office-time.ts
var import_dayjs = __toESM(require_dayjs_min());
var import_utc = __toESM(require_utc());
import_dayjs.default.extend(import_utc.default);
var OFFICE_UTC_OFFSET_MINUTES = 8 * 60;
function officeTime(at9) {
  return (0, import_dayjs.default)(at9).utcOffset(OFFICE_UTC_OFFSET_MINUTES);
}
var DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
function officeDay(at9) {
  return DATE_ONLY.test(at9) ? (0, import_dayjs.default)(at9) : officeTime(at9);
}

// src/lib/marketing/buddy/data.ts
var import_dayjs2 = __toESM(require_dayjs_min());

// src/lib/marketing/flow.ts
var PIC_ID = "pic";
var ASSIGN_ID = "assign";
var NEXT_ID = "next";
var isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function levelFromRow(v) {
  if (!isObj(v)) return null;
  if (Array.isArray(v.ids)) {
    const ids = [...new Set(v.ids.filter((x) => typeof x === "string" && x.length > 0))];
    const lv = { ids, rule: v.rule === "all" ? "all" : "any" };
    if (ids.includes(NEXT_ID) && typeof v.nextWho === "string" && v.nextWho) lv.nextWho = v.nextWho;
    return lv;
  }
  if (v.kind === "person" && typeof v.staff === "string") return { ids: [v.staff], rule: "any" };
  if (v.kind === "pic") return { ids: [PIC_ID], rule: "any" };
  if (v.kind === "assign") return { ids: [typeof v.staff === "string" && v.staff ? v.staff : ASSIGN_ID], rule: "any" };
  return null;
}
var levelsFromRow = (v) => Array.isArray(v) ? v.map(levelFromRow).filter((l) => !!l) : [];
function levelIds(level2) {
  return [...new Set(level2.ids.flatMap((id2) => id2 === NEXT_ID ? level2.nextWho ? [level2.nextWho] : [] : [id2]))];
}
var dueAt = (dueOn) => /* @__PURE__ */ new Date(`${dueOn.slice(0, 10)}T18:00:00+08:00`);
var DAY_MS = 864e5;
function lateDays(dueOn, end) {
  if (!dueOn) return 0;
  const diff = Math.ceil((end.getTime() - dueAt(dueOn).getTime()) / DAY_MS);
  return diff > 0 ? diff : 0;
}
var DEFAULT_OVERDUE = { days: 1, notify: ["doer", "mm"], action: "remind", repeat: true };
var OD_NOTIFY = ["doer", "mm", "director", "next"];
function overdueFromRow(v) {
  if (!isObj(v)) return { ...DEFAULT_OVERDUE, notify: [...DEFAULT_OVERDUE.notify] };
  const days = typeof v.days === "number" && Number.isFinite(v.days) ? Math.min(10, Math.max(1, Math.trunc(v.days))) : DEFAULT_OVERDUE.days;
  const notify = Array.isArray(v.notify) ? OD_NOTIFY.filter((k) => v.notify.includes(k)) : [...DEFAULT_OVERDUE.notify];
  return { days, notify, action: v.action === "reassign" ? "reassign" : "remind", repeat: v.repeat !== false };
}
var FIN_NOTIFY = ["all", "mm", "pic", "req"];
var CELEB_KEYS = ["fireworks", "cheers", "movie", "confetti", "custom"];
var defaultFinish = (category) => ({
  notify: ["all"],
  after: "close",
  picText: `Your ${category.toLowerCase()} is ready`,
  celebration: "fireworks",
  gifPath: null
});
function finishFromRow(v, category) {
  const d = defaultFinish(category);
  if (!isObj(v)) return d;
  const gifPath = typeof v.gifPath === "string" && v.gifPath ? v.gifPath : null;
  const celebration = CELEB_KEYS.find((k) => k === v.celebration) ?? d.celebration;
  return {
    notify: Array.isArray(v.notify) ? FIN_NOTIFY.filter((k) => v.notify.includes(k)) : d.notify,
    after: v.after === "feedback" ? "feedback" : "close",
    picText: typeof v.picText === "string" ? v.picText.slice(0, 120) : d.picText,
    // A custom celebration with no GIF falls back to the default.
    celebration: celebration === "custom" && !gifPath ? d.celebration : celebration,
    gifPath
  };
}

// src/lib/marketing/groups.ts
var groupOf = (title2) => (title2 ?? "").trim().replace(/\s+/g, " ");

// src/lib/marketing/board.ts
var EVERY = ["1w", "2w", "4w", "1m"];
var DATE_KINDS = ["post", "shoot", "meeting", "ads_live", "ads_end", "report"];
var TEAMS = ["manager", "content", "social", "design", "ads", "brand"];
var KINDS = ["product", "quick", "recurring", "deliverable"];
var PSTATUS = ["minutes", "waiting_pic", "changes", "approved", "planning", "active", "paused", "done", "cancelled"];
var SSTATUS = ["planned", "todo", "accepted", "review", "changes", "done"];
var TSTATUS = ["todo", "working", "ready", "revising", "approved"];
var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
var isObj2 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str = (v) => typeof v === "string" ? v : "";
var strOrNull = (v) => typeof v === "string" && v ? v : null;
var day = (v) => typeof v === "string" && DAY_RE.test(v.slice(0, 10)) ? v.slice(0, 10) : null;
var int = (v, fallback = 0) => {
  const n2 = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n2) ? Math.trunc(n2) : fallback;
};
var list = (v) => Array.isArray(v) ? v.filter(isObj2) : [];
var oneOf = (v, all3, fallback) => all3.includes(v) ? v : fallback;
function approver(v) {
  if (!isObj2(v)) return null;
  if (v.kind === "pic") return v.all === true ? { kind: "pic", all: true } : { kind: "pic" };
  if (v.kind === "person" && str(v.staff)) return { kind: "person", staff: str(v.staff) };
  const lv = Array.isArray(v.ids) ? levelFromRow(v) : null;
  return lv ? idApprover(levelIds(lv)[0], v.picAll === true) : null;
}
function idApprover(id2, picAll = false) {
  if (!id2 || id2 === "assign") return null;
  return id2 === PIC_ID ? picAll ? { kind: "pic", all: true } : { kind: "pic" } : { kind: "person", staff: id2 };
}
function recur(v) {
  if (!isObj2(v)) return null;
  const runs = (Array.isArray(v.runs) ? v.runs : []).map(day).filter((d) => !!d);
  return { runs, status: oneOf(v.status, ["active", "paused", "ended"], "active"), rule: isObj2(v.rule) ? v.rule : null };
}
var EMPTY_BOARD = { today: "", me: null, team: [], subs: [], projects: [], stages: [], subtasks: [], holidays: [], dates: [], ads: [] };
function personFromRow(p) {
  return {
    id: str(p.id),
    user: strOrNull(p.user),
    full: str(p.full),
    first: str(p.first) || str(p.full).trim().split(/\s+/)[0] || "",
    title: strOrNull(p.title),
    team: TEAMS.includes(p.team) ? p.team : null,
    role: strOrNull(p.role),
    color: strOrNull(p.color),
    capacity: Math.max(1, int(p.capacity, 5))
  };
}
function subFromRow(s) {
  return {
    id: str(s.id),
    code: str(s.code),
    name: str(s.name) || str(s.code),
    dot: str(s.dot) || "oklch(0.62 0.02 60)",
    emoji: str(s.emoji) || "\u{1F3E2}",
    client: s.client === true,
    pic: strOrNull(s.pic),
    ..."pic2" in s || "whatsapp" in s ? { whatsapp: strOrNull(s.whatsapp), pic2: strOrNull(s.pic2), whatsapp2: strOrNull(s.whatsapp2) } : {}
  };
}
function projectFromRow(p) {
  return {
    id: str(p.id),
    trackId: str(p.trackId),
    kind: oneOf(p.kind, KINDS, "quick"),
    sub: str(p.sub),
    title: str(p.title),
    status: oneOf(p.status, PSTATUS, "active"),
    workflow: strOrNull(p.workflow),
    owner: strOrNull(p.owner),
    pic: strOrNull(p.pic),
    cur: Math.max(0, int(p.cur)),
    series: strOrNull(p.series),
    run: p.run == null ? null : int(p.run),
    parent: strOrNull(p.parent),
    qType: strOrNull(p.qType),
    recur: recur(p.recur),
    startsOn: day(p.startsOn),
    dueOn: day(p.dueOn),
    ..."by" in p ? { by: strOrNull(p.by) } : {},
    createdAt: str(p.createdAt),
    updatedAt: str(p.updatedAt),
    doneAt: strOrNull(p.doneAt),
    campaign: campaignFromRow(p.campaign)
  };
}
function sourceFromRow(v) {
  if (!isObj2(v) || typeof v.id !== "string" || !v.id) return null;
  return { id: v.id, trackId: str(v.trackId), title: str(v.title), kind: oneOf(v.kind, KINDS, "quick"), status: oneOf(v.status, PSTATUS, "active"), owner: str(v.owner) };
}
function postedFromRow(v) {
  if (!isObj2(v) || typeof v.link !== "string" || !v.link) return null;
  return { at: str(v.at), name: str(v.name) || "Somebody", link: v.link };
}
function campaignFromRow(v) {
  if (!isObj2(v)) return null;
  const from = day(v.from), until = day(v.until);
  return from && until && until >= from ? { from, until } : null;
}
function stageFromRow(s) {
  return {
    project: str(s.project),
    idx: Math.max(0, int(s.idx)),
    name: str(s.name),
    dept: groupOf(str(s.dept)),
    owner: strOrNull(s.owner),
    appr: (Array.isArray(s.appr) ? s.appr : []).map(approver).filter((a) => !!a),
    levels: levelsFromRow(Array.isArray(s.levels) ? s.levels : s.appr),
    ...s.mode === "prev" ? { mode: "prev", cands: (Array.isArray(s.cands) ? s.cands : []).filter((x) => typeof x === "string") } : {},
    apprOk: isObj2(s.apprOk) ? Object.fromEntries(Object.entries(s.apprOk).filter(([k]) => !!k).map(([k, at9]) => [k, typeof at9 === "string" && at9 ? at9 : "yes"])) : {},
    split: s.split === true,
    sla: Math.max(1, int(s.sla, 1)),
    startsOn: day(s.startsOn),
    dueOn: day(s.dueOn),
    status: oneOf(s.status, SSTATUS, "planned"),
    apprIdx: Math.max(0, int(s.apprIdx)),
    ver: Math.max(0, int(s.ver)),
    changes: isObj2(s.changes) ? { by: str(s.changes.by), reason: str(s.changes.reason), from: strOrNull(s.changes.from) } : null,
    enteredAt: strOrNull(s.enteredAt),
    acceptedAt: strOrNull(s.acceptedAt),
    startedAt: strOrNull(s.startedAt),
    submittedAt: strOrNull(s.submittedAt),
    doneAt: strOrNull(s.doneAt)
  };
}
function subtaskFromRow(t) {
  const delivery = deliveryFromRow(t.delivery);
  return {
    id: str(t.id),
    project: str(t.project),
    stage: Math.max(0, int(t.stage)),
    title: str(t.title),
    assignee: str(t.assignee),
    dueOn: day(t.dueOn),
    status: oneOf(t.status, TSTATUS, "working"),
    returns: Math.max(0, int(t.returns)),
    delivery,
    code: str(t.code),
    field: strOrNull(t.field),
    by: strOrNull(t.by),
    createdAt: strOrNull(t.createdAt),
    ...t.givenAt ? { givenAt: strOrNull(t.givenAt) } : {},
    acceptedAt: strOrNull(t.acceptedAt),
    startedAt: strOrNull(t.startedAt),
    sentAt: strOrNull(t.sentAt) ?? delivery?.at ?? null,
    v: Math.max(0, int(t.v, delivery?.v ?? 0)),
    // Its approval is the last thing written on it.
    ...t.status === "approved" && t.updatedAt ? { okAt: strOrNull(t.updatedAt) } : {}
  };
}
function deliveryFromRow(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const d = v;
  const n2 = int(d.v);
  if (n2 < 1) return null;
  return {
    v: n2,
    files: list(d.files).filter((f) => str(f.path)).map((f) => ({ path: str(f.path), name: str(f.name) || str(f.path).split("/").pop() || "File", size: Math.max(0, int(f.size)), mime: str(f.mime) })),
    links: list(d.links).filter((l) => str(l.url)).map((l) => ({ url: str(l.url), label: str(l.label) })),
    note: strOrNull(d.note),
    at: strOrNull(d.at)
  };
}
function holidaysFromRow(v) {
  return list(v).filter((h) => day(h.day)).map((h) => ({ day: day(h.day), name: str(h.name) }));
}
var rowsOf = list;
function boardFromRow(v) {
  if (!isObj2(v)) return EMPTY_BOARD;
  return {
    today: day(v.today) ?? "",
    me: strOrNull(v.me),
    team: list(v.team).filter((p) => str(p.id)).map(personFromRow),
    subs: list(v.subs).filter((s) => str(s.id) && str(s.code)).map(subFromRow),
    projects: list(v.projects).filter((p) => str(p.id) && str(p.trackId) && str(p.sub)).map(projectFromRow),
    stages: list(v.stages).filter((s) => str(s.project)).map(stageFromRow),
    subtasks: list(v.subtasks).filter((x) => str(x.id) && str(x.project) && str(x.assignee)).map(subtaskFromRow),
    holidays: holidaysFromRow(v.holidays),
    dates: list(v.dates).flatMap((d) => {
      const kind = DATE_KINDS.find((k) => k === d.kind);
      const when = day(d.day);
      return kind && when && str(d.project) && str(d.field) ? [{ project: str(d.project), stage: Math.max(0, int(d.stage)), field: str(d.field), kind, day: when, pic: d.pic === true, posted: postedFromRow(d.posted) }] : [];
    }),
    ads: list(v.ads).flatMap((a) => {
      const every = EVERY.find((e) => e === a.every);
      const startsOn = day(a.startsOn);
      const last2 = a.lastNo == null ? 0 : int(a.lastNo);
      return every && startsOn && str(a.project) ? [{
        project: str(a.project),
        every,
        startsOn,
        lastNo: last2 >= 1 ? last2 : null,
        published: (Array.isArray(a.published) ? a.published : []).map((n2) => int(n2)).filter((n2) => n2 >= 1)
      }] : [];
    })
  };
}
var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var dayValue = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12);
var dayOf = (t) => new Date(t).toISOString().slice(0, 10);
var addDays = (d, n2) => dayOf(dayValue(d) + n2 * 864e5);
function addMonths(d, n2) {
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7) - 1 + n2;
  const yy = y + Math.floor(m / 12);
  const mm = (m % 12 + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, "0")}-01`;
}
var daysBetween = (a, b) => Math.round((dayValue(b) - dayValue(a)) / 864e5);
var weekdayOf = (d) => (new Date(dayValue(d)).getUTCDay() + 6) % 7;
var mondayOf = (d) => addDays(d, -weekdayOf(d));
var OFFICE_SHIFT = 8 * 36e5;
var WORK_SPANS = [[9, 13], [14, 18]];
var ACCEPT_HOURS = 4;
function workingHours(fromIso, to, holidays) {
  const a = Date.parse(fromIso);
  const b = to.getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  const la = a + OFFICE_SHIFT;
  const lb = b + OFFICE_SHIFT;
  let ms = 0;
  for (let d = Math.floor(la / 864e5) * 864e5; d < lb; d += 864e5) {
    const day5 = new Date(d).toISOString().slice(0, 10);
    if (weekdayOf(day5) >= 5 || holidays.has(day5)) continue;
    for (const [h1, h2] of WORK_SPANS) ms += Math.max(0, Math.min(d + h2 * 36e5, lb) - Math.max(d + h1 * 36e5, la));
  }
  return ms / 36e5;
}
var shortDay = (d) => `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}`;
var MONTH_SHORT = MON;
function indexBoard(b) {
  const people = new Map(b.team.map((p) => [p.id, p]));
  const subs3 = new Map(b.subs.map((s) => [s.id, s]));
  const stages2 = /* @__PURE__ */ new Map();
  for (const s of b.stages) stages2.set(s.project, [...stages2.get(s.project) ?? [], s]);
  for (const l of stages2.values()) l.sort((a, c) => a.idx - c.idx);
  const subtasks = /* @__PURE__ */ new Map();
  for (const t of b.subtasks) {
    const k = `${t.project}:${t.stage}`;
    subtasks.set(k, [...subtasks.get(k) ?? [], t]);
  }
  return {
    person: (id2) => id2 ? people.get(id2) : void 0,
    sub: (id2) => id2 ? subs3.get(id2) : void 0,
    stagesOf: (id2) => stages2.get(id2) ?? [],
    subtasksOf: (id2, stage) => subtasks.get(`${id2}:${stage}`) ?? []
  };
}
function isSeries(p) {
  return p.kind === "recurring" && !p.series;
}

// src/lib/marketing/ads.ts
var ADS_FIGURES = [
  { key: "spendToDate", label: "Spend so far", fmt: "rm", from: "meta" },
  { key: "spend", label: "Spend", fmt: "rm", from: "meta" },
  { key: "leads", label: "Leads", fmt: "n", from: "crm" },
  { key: "cpl", label: "Cost per lead", fmt: "rm2", from: "both" },
  { key: "appt", label: "Appointments", fmt: "n", from: "crm" },
  { key: "apptRate", label: "Appointment rate", fmt: "pct", from: "crm" },
  { key: "cpa", label: "Cost per appointment", fmt: "rm2", from: "both" },
  { key: "showup", label: "Showed up", fmt: "n", from: "crm" },
  { key: "showRate", label: "Show-up rate", fmt: "pct", from: "crm" },
  { key: "won", label: "Won", fmt: "n", from: "crm" },
  { key: "winRate", label: "Win rate", fmt: "pct", from: "crm" },
  { key: "wonAmount", label: "Won amount", fmt: "rm", from: "crm" },
  { key: "roas", label: "ROAS", fmt: "x", from: "both" },
  { key: "impr", label: "Impressions", fmt: "n", from: "meta" },
  { key: "reach", label: "Reach", fmt: "n", from: "meta" },
  { key: "clicks", label: "Link clicks", fmt: "n", from: "meta" },
  { key: "ctr", label: "CTR (link)", fmt: "pct", from: "meta" },
  { key: "msgconv", label: "Conversations started", fmt: "n", from: "meta" },
  { key: "cpmsg", label: "Cost per conversation", fmt: "rm2", from: "meta" }
];
var ADS_KEYS = ADS_FIGURES.map((f) => f.key);
var FIGURE = new Map(ADS_FIGURES.map((f) => [f.key, f]));

// src/lib/marketing/recur.ts
var isObj3 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function ruleFromRow(v) {
  if (!isObj3(v) || !["daily", "weekly", "monthly"].includes(String(v.freq)) || typeof v.start !== "string") return null;
  const every = Number(v.every);
  return {
    freq: v.freq,
    days: Array.isArray(v.days) ? v.days.map(Number).filter((n2) => n2 >= 1 && n2 <= 7) : [],
    every: every === 2 || every === 4 ? every : 1,
    mday: v.mday === "last" ? "last" : /^([1-9]|[12]\d|3[01])$/.test(String(v.mday)) ? `${Number(v.mday)}` : "1",
    start: v.start.slice(0, 10),
    endMode: v.endMode === "date" || v.endMode === "count" ? v.endMode : "never",
    end: typeof v.end === "string" ? v.end.slice(0, 10) : "",
    count: Number.isFinite(Number(v.count)) ? Math.trunc(Number(v.count)) : 0,
    ...typeof v.first === "string" && v.first ? { first: v.first.slice(0, 10), lead: Number.isInteger(v.lead) ? v.lead : 0 } : {}
  };
}

// src/lib/marketing/stand.ts
var LANES = {
  new: { says: "Assigned", sign: "inbox", tone: "ink" },
  todo: { says: "Pending", sign: "empty", tone: "grey" },
  way: { says: "On the way", sign: "ring", tone: "run" },
  back: { says: "Changes", sign: "back", tone: "redo" },
  ok: { says: "Approval", sign: "stamp", tone: "wait" },
  done: { says: "Done", sign: "tick", tone: "done" },
  off: { says: "Paused", sign: "date", tone: "grey" }
};
var RANK = { ok: 2, back: 3, new: 4, todo: 5, way: 6, off: 7, done: 8 };
var NONE = /* @__PURE__ */ new Set();
function standOf({ lane, says, part = 0, due = null, came = null }, now2) {
  const own = says ? { ...LANES[lane], says } : LANES[lane];
  const rest = { lane, own, part: Math.max(12, Math.min(100, Math.round(part * 100))) };
  const late = lane === "done" || lane === "off" ? 0 : lateDays(due, now2);
  if (late) return { ...rest, late, rank: 0, says: `${late} day${late === 1 ? "" : "s"} late`, sign: "late", tone: "late" };
  if (lane === "new" && came && workingHours(came, now2, NONE) >= ACCEPT_HOURS) return { ...rest, late, rank: 1, says: "Not accepted", sign: "late", tone: "late" };
  return { ...rest, ...own, late, rank: RANK[lane] };
}
function stageLane(s) {
  if (s.status === "done") return "done";
  if (s.status === "review") return "ok";
  if (s.status === "changes") return "back";
  if (s.status === "accepted") return s.startedAt ? "way" : "todo";
  return "new";
}
function subtaskLane(t) {
  if (t.status === "approved") return "done";
  if (t.status === "ready") return "ok";
  if (t.status === "revising") return "back";
  return t.status === "todo" ? "new" : t.startedAt ? "way" : "todo";
}
var BEFORE = {
  minutes: ["todo", "Draft"],
  waiting_pic: ["ok"],
  changes: ["back"],
  approved: ["todo"],
  planning: ["todo"],
  paused: ["off"],
  cancelled: ["off", "Cancelled"],
  done: ["done"]
};
function taskStand(p, stages2, now2) {
  if (isSeries(p) && p.status === "active") return standOf({ lane: "off", says: p.recur?.status === "paused" ? "Paused" : p.recur?.status === "ended" ? "Ended" : "Repeats" }, now2);
  const before = BEFORE[p.status];
  if (before) return standOf({ lane: before[0], says: before[1] }, now2);
  const s = stages2.find((x) => x.idx === p.cur);
  if (!s) return standOf({ lane: "way", due: p.dueOn }, now2);
  return standOf({ lane: stageLane(s), part: s.idx / stages2.length, due: s.dueOn, came: s.enteredAt }, now2);
}
var subtaskStand = (t, now2) => standOf({ lane: subtaskLane(t), part: 1 / 3, due: t.dueOn, came: t.givenAt ?? t.createdAt }, now2);

// src/lib/marketing/buddy/rules.ts
var MIN = 6e4;
var BREAK = 10 * MIN;
var AWAY = 180 * MIN;
var AGAIN = 10 * MIN;
var GAP = { hour: 60 * MIN, half: 30 * MIN };
var KEEP_MS = 7 * 864e5;

// src/lib/marketing/buddy/data.ts
var spoken = (name) => name.length > 2 && name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name;

// src/lib/marketing/shell.ts
var calledName = (name) => name.split(/\s+/).map(spoken).join(" ");
function personHue(id2) {
  if (!id2) return 60;
  let h = 0;
  for (const ch of id2) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// src/test/mkt-sample.ts
var read = (file2) => JSON.parse(readFileSync(join(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data", file2), "utf8"));
var TASKS = read("tasks.json");
var FLOWS = read("workflows.json").rows;
var MINUTES = read("minutes.json").rows;
var SAMPLE_TODAY = "2026-12-24";
var SAMPLE_NOW = /* @__PURE__ */ new Date("2026-12-24T17:05:00+08:00");
var HUES = { Aina: 190, Ali: 300, Hafiz: 350, Jason: 230, Mei: 60, Rachel: 30, Siti: 330, "Wei Lun": 265 };
var idOf = (name) => {
  const base = name.toLowerCase().replace(" ", "");
  for (let n2 = 0; ; n2++) if (personHue(`${base}${n2}`) === HUES[name]) return `${base}${n2}`;
};
var IDS = Object.fromEntries(Object.keys(HUES).map((n2) => [n2, idOf(n2)]));
var sampleStaff = (name) => IDS[name] ?? null;
var TEAM = Object.keys(HUES).map((n2) => ({ id: IDS[n2], user: `login-${IDS[n2]}`, first: n2, full: n2, title: n2 === "Rachel" ? "MARKETING MANAGER" : null, capacity: 5 }));
var COMPANIES = {
  "2990 Home": "2990",
  Carres: "CAR",
  Dreamcrafter: "DC",
  "Hookka Industries": "HK",
  "Houzs Century": "HC",
  "The Conts": "CONTS",
  "Lumen Caf\xE9": "LUME"
};
var SUBS = Object.entries(COMPANIES).map(([name, code]) => ({ id: `co-${code}`, code, name, dot: "gray", emoji: "", client: code === "LUME" }));
var FLOW_OF = {
  "TSK-2990-2612-008": "banner",
  "TSK-HC-2612-020": "booth",
  "TSK-CAR-2612-013": "banner",
  "TSK-CAR-2612-014": "reels",
  "TSK-DC-2612-004": "reels",
  "MKT-CAR-2612-003-D05": "reels",
  "TSK-2990-2612-009": "banner",
  "TSK-LUME-2612-001": "banner",
  "TSK-HC-2612-021": "booth",
  "TSK-HK-2612-006": "shots",
  "TSK-HC-2612-018": "ads",
  "RCR-CONTS-2612-002-R04": "weekly",
  "MKT-CAR-2612-003-D01": "photo",
  "MKT-CAR-2612-003-D02": "photo",
  "MKT-CAR-2612-003-D03": "photo",
  "TSK-CONTS-2612-003": "landing"
};
var TYPE = { text: "Text", table: "Table", file: "File", photo: "File", video: "File", tick: "Checkbox", date: "Date", link: "Text", place: "Text" };
var ANSWER = {
  Hook: "Old sofa out, new sofa in.",
  "Edit notes": "28 s cut, two endings",
  Caption: "New year, new sofa.",
  "Ad copy": "Try every mattress at the fair this weekend.",
  Copy: "Year-end clearance",
  Numbers: "82% full this week",
  "Booth size": "6 m x 3 m",
  "Script doc": "Script v1.docx",
  "Floor plan": "Hall A floor plan.pdf"
};
var SHOTS = [["Old sofa goes out the door", "Tired of the same sofa?", "8"], ["New sofa comes in, family sits down", "Swap it, on subscription.", "16"], ["Logo and price", "New year, new sofa.", "6"]];
var at = (t) => t ? `${t.replace(" ", "T")}:00+08:00` : null;
var level = (name) => ({ ids: [name === "PIC" ? "pic" : IDS[name]], rule: "any" });
var over = (id2) => /^(.*)-S\d+$/.exec(id2)?.[1] ?? null;
var all = TASKS.tasks.filter((t) => !over(t.id));
var parts = TASKS.tasks.filter((t) => over(t.id));
function asked(t, p) {
  if (p[6]) return { todo: p[6], ok: p[7] ?? [] };
  const mine = FLOWS.find((f) => f.id === FLOW_OF[t.id])?.stages ?? [];
  return mine.find((s) => s.name === p[0]) ?? FLOWS.flatMap((f) => f.stages).find((s) => s.name === p[0]) ?? { todo: [], ok: [] };
}
var formOf = (todo) => todo.map(([type, label, , table]) => ({
  label,
  type: TYPE[type] ?? "Text",
  ...table ? { cols: ["", ...table.cols].map((name) => ({ name: name || "Part", type: "Text" })), rows: table.rows.map((r) => [r, ...table.cols.map(() => "")]) } : {}
}));
function workOf(t, idx, todo) {
  const said3 = t.said?.[idx] ?? {};
  const vals = {};
  const files = [];
  for (const [type, name] of todo) {
    const answer = said3[name] ?? ANSWER[name];
    if (type === "table") vals[name] = { rows: SHOTS.map((r, i) => [["Opening", "Middle", "Ending"][i], ...r]) };
    else if (type === "tick") vals[name] = true;
    else if (type === "photo" || type === "video" || type === "file") {
      const list3 = type === "photo" ? [`${name} 1.jpg`, `${name} 2.jpg`] : [type === "video" ? `${name}.mp4` : answer ?? `${name}.pdf`];
      list3.forEach((n2, k) => files.push({
        path: `stage/${t.id}/${idx}-${k}/${n2}`,
        name: n2,
        size: 2048,
        mime: type === "photo" ? "image/jpeg" : type === "video" ? "video/mp4" : "application/pdf",
        field: name,
        by: "Ali"
      }));
    } else vals[name] = answer ?? `Done by ${t.path[idx][1]}`;
  }
  return { notes: "", links: [], vals, files };
}
var statusOf = (t) => t.status === "Assigned" ? "todo" : t.status === "Changes requested" ? "changes" : /^(Needs|Waiting)/.test(t.status) ? "review" : "accepted";
var where = (t) => {
  const i = t.path.findIndex((p) => !p[4]);
  return i < 0 ? t.path.length : i;
};
function stagesOf(t) {
  const cur = where(t);
  return t.path.map((p, idx) => {
    const { todo, ok } = asked(t, p);
    const log = p[5] ?? [];
    const came = at(idx ? t.path[idx - 1][4] : t.made[0]);
    const sentBack = [...log].reverse().find((l) => l[2].startsWith("asked for"));
    const status = idx < cur ? "done" : idx > cur ? "planned" : statusOf(t);
    const taken = at(log.find((l) => l[2] === "accepted")?.[0]) ?? came;
    const vers = log.filter((l) => l[2].startsWith("submitted")).length;
    return {
      project: t.id,
      idx,
      name: p[0],
      owner: IDS[p[1]] ?? null,
      levels: ok.map(level),
      appr: ok.map(level),
      sla: p[3] || 1,
      dueOn: p[2],
      status,
      apprIdx: 0,
      ver: vers || (status === "done" || status === "review" ? 1 : 0),
      apprOk: {},
      enteredAt: idx <= cur ? came : null,
      acceptedAt: idx < cur || idx === cur && status !== "todo" ? taken : null,
      startedAt: idx < cur || idx === cur && status !== "todo" && t.status !== "Pending" ? taken : null,
      submittedAt: null,
      doneAt: at(p[4]),
      changes: status === "changes" ? { by: sentBack?.[1] ?? "Rachel", reason: sentBack?.[3] ?? "" } : null,
      spec: { form: formOf(todo) },
      work: idx < cur || status === "review" || status === "changes" || idx === cur && t.said?.[idx] ? workOf(t, idx, todo) : {}
    };
  });
}
function projectOf2(t) {
  const cur = where(t);
  const done = cur === t.path.length;
  return {
    id: t.id,
    trackId: t.id,
    kind: t.id.startsWith("RCR") ? "recurring" : t.id.startsWith("MKT") ? "deliverable" : "quick",
    series: t.id.startsWith("RCR") ? "series" : null,
    run: 4,
    sub: `co-${COMPANIES[t.co]}`,
    title: t.name,
    status: done ? "done" : "active",
    owner: IDS[t.made[1]] ?? null,
    by: t.made[1],
    pic: t.co === "Carres" ? "Kelvin" : null,
    cur: Math.min(cur, t.path.length - 1),
    dueOn: t.path.at(-1)?.[2],
    createdAt: at(t.made[0]),
    updatedAt: at(t.made[0]),
    doneAt: done ? at(t.path.at(-1)?.[4]) : null,
    brief: TASKS.briefs[t.id] ?? null
  };
}
function partOf(t) {
  const [taken, sent] = [t.path.find((p) => p[0] === "Accepted"), t.path.find((p) => p[0] === "Delivered")];
  const doer = t.who ?? t.path[0][1];
  return {
    id: t.id,
    code: t.id,
    project: over(t.id),
    stage: 0,
    title: t.name,
    assignee: IDS[doer],
    by: `login-${IDS[t.made[1]]}`,
    createdAt: at(t.made[0]),
    dueOn: t.path.find((p) => p[0] !== "Accepted")?.[2],
    status: sent ? "ready" : "working",
    returns: 0,
    field: null,
    acceptedAt: at(taken?.[4]),
    startedAt: at(taken?.[4]),
    sentAt: at(sent?.[4]),
    v: sent ? 1 : 0,
    ask: null,
    work: sent ? { notes: "6.0 m wide, 2.8 m high" } : {},
    delivery: sent ? { v: 1, note: "6.0 m wide, 2.8 m high", files: [], links: [], at: at(sent[4]) } : null
  };
}
var sampleBoard = (me = "Rachel") => ({
  today: SAMPLE_TODAY,
  me: IDS[me],
  team: TEAM,
  subs: SUBS,
  projects: all.map(projectOf2),
  stages: all.flatMap(stagesOf),
  subtasks: parts.map(partOf),
  holidays: [],
  dates: [],
  ads: []
});
var sampleMinutes = () => ({
  subs: SUBS.map(({ id: id2, name, emoji }) => ({ id: id2, name, emoji })),
  people: Object.fromEntries(Object.entries(IDS).map(([name, id2]) => [id2, name])),
  rows: MINUTES.map((m) => {
    const written = (t) => m.parts.find((p) => p.t === t)?.v ?? [];
    return {
      id: m.id,
      code: m.id,
      title: m.name,
      intake: false,
      status: !m.done ? "draft" : m.ok && !m.signed?.pic ? "sent" : "completed",
      writer: IDS[m.who],
      by: m.who,
      mine: true,
      day: m.on,
      made: m.on,
      madeAt: at(`${m.on} 09:00`),
      updatedAt: at(`${m.on} 09:00`),
      project: null,
      trackId: null,
      attendees: m.people.map((n2) => IDS[n2]),
      who: m.people.map((n2) => IDS[n2]),
      text: "",
      decided: written("decide").slice(0, 3),
      acts: written("action").slice(0, 4).map(([what, who, due]) => [what, IDS[who], due]),
      links: m.tasks.map((id2) => {
        const t = all.find((x) => x.id === id2);
        return { id: id2, trackId: id2, title: t?.name ?? id2, sub: t ? `co-${COMPANIES[t.co]}` : "" };
      })
    };
  })
});
var WHAT = [
  [/^submitted/, "submitted"],
  [/^approved/, "approved"],
  [/^asked for/, "changes"],
  [/^accepted/, "accepted"],
  [/^moved/, "moved"],
  [/^reassigned/, "reassigned"],
  [/^nudged/, "nudged"]
];
function sampleTask(code, me = "Rachel", manages = me === "Rachel") {
  const t = all.find((x) => x.id === (over(code) ?? code));
  let id2 = 0;
  const events = [{ id: ++id2, at: at(t.made[0]), actor: t.made[1], action: "created" }].concat(t.path.flatMap((p, stage) => (p[5] ?? []).flatMap((l) => {
    const action = WHAT.find(([re]) => re.test(l[2]))?.[1];
    return action ? [{ id: ++id2, at: at(l[0]), actor: l[1], action, stage, stageName: p[0], version: /v\d+/.exec(l[2])?.[0] ?? null, reason: l[3] ?? null, fromTo: l[2].includes(", ") ? l[2].split(", ").pop() : null }] : [];
  })));
  return {
    today: SAMPLE_TODAY,
    me: IDS[me],
    manages,
    team: TEAM,
    sub: SUBS.find((s) => s.id === `co-${COMPANIES[t.co]}`),
    project: projectOf2(t),
    stages: stagesOf(t),
    subtasks: parts.filter((x) => over(x.id) === t.id).map(partOf),
    events,
    holidays: [],
    minutes: null,
    series: null
  };
}

// src/test/mkt-sample-space.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join2 } from "node:path";
var TASKS2 = JSON.parse(readFileSync2(join2(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/tasks.json"), "utf8")).tasks;
var at2 = (t) => t ? `${t.replace(" ", "T")}:00+08:00` : null;
var now = (t) => t.path.findIndex((p) => !p[4]);
var opener = (t) => / run \d+$/.test(t.made[1]) ? "Rachel" : t.made[1];
function sampleSpaceBoard(me = "Rachel") {
  const board2 = sampleBoard(me);
  const by = new Map(TASKS2.map((t) => [t.id, t]));
  return {
    ...board2,
    projects: board2.projects.map((p) => ({ ...p, owner: sampleStaff(opener(by.get(String(p.id)))) })),
    stages: board2.stages.map((s) => ({
      ...s,
      submittedAt: at2((by.get(String(s.project))?.path[Number(s.idx)]?.[5] ?? []).filter((l) => /^(submitted|sent)/.test(l[2])).at(-1)?.[0])
    }))
  };
}
var MISSING = { "TSK-HC-2612-021": { missing: ["Booth size", "Floor plan"], open: 2 }, "TSK-CONTS-2612-003": { missing: ["Artwork"] } };
function sampleSpaceWork(who = "Rachel", nudges = []) {
  const staff = sampleStaff(who);
  return {
    staff,
    nudges,
    parts: TASKS2.filter((t) => opener(t) === who || t.path.some((p) => p[4] && p[1] === who || (p[5] ?? []).some((l) => l[1] === who && !l[2].startsWith("nudged")))).map((t) => t.id),
    hands: TASKS2.filter((t) => now(t) >= 0 && (t.who ?? t.path[now(t)][1]) === who).map((t) => {
      const by = (t.path[now(t)][5] ?? []).filter((l) => l[2].startsWith("reassigned")).at(-1)?.[1];
      return { key: t.id, open: MISSING[t.id]?.open ?? 0, missing: MISSING[t.id]?.missing ?? [], from: by ? { staff: sampleStaff(by), name: by } : null };
    })
  };
}

// src/test/mkt-sample-campaigns.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";
var root = join3(process.cwd(), "docs/design_handoff_marketing_view_v2");
var DEALS = JSON.parse(readFileSync3(join3(root, "sample-data/campaigns.json"), "utf8")).rows;
var GOODS = JSON.parse(/goods = (\{.*\});/.exec(readFileSync3(join3(root, "design/Campaign.dc.html"), "utf8"))?.[1] ?? "{}");
var KIND = { promo: "promotion", launch: "launch", fair: "fair", festive: "festive", brand: "branding" };
var GIVE = { off: "discount", gift: "gift", vouch: "voucher", more: "other" };
var ERP = { Sofa: "SOFA", Mattress: "MATTRESS", Bedframe: "BEDFRAME", Accessory: "ACCESSORY", "Sofa accessory": "FABRIC_ACCESSORY" };
var subs = rowsOf(sampleBoard().subs);
var coOf = (name) => subs.find((s) => s.name === name);
var file = (k) => `campaign/${k.replace("./pictures/", "")}`;
var at3 = (t) => `${t.replace(" ", "T")}:00+08:00`;
var idOf2 = (id2) => {
  const [, kind, cat] = id2.split("/");
  return kind === "all" ? cat ? `all:${ERP[cat] ?? cat}` : "all" : `model:${kind}`;
};
var products = (d) => d.products.map((p) => ({ ...p.id ? { id: idOf2(p.id) } : {}, name: p.name, ...p.cat ? { cat: p.cat } : {} }));
var offers = (d) => d.offer.map((o, i) => ({ id: `o${i + 1}`, kind: GIVE[o.k], text: o.v, ...o.rm ? { value: +o.rm } : {}, ...o.n ? { stock: +o.n } : {}, ...o.min ? { min: +o.min } : {} }));
var head = (d, me, manages) => {
  const co = coOf(d.co);
  return {
    id: d.id,
    code: d.id,
    sub: co.id,
    co: { code: co.code, name: co.name },
    kind: KIND[d.type],
    name: d.name,
    theme: d.theme,
    products: products(d),
    offers: offers(d),
    from: d.from,
    until: d.to,
    by: d.made[1],
    madeAt: at3(d.made[0]),
    mine: manages || d.made[1] === me
  };
};
var sampleCampaigns = (me = "Rachel") => ({
  today: SAMPLE_TODAY,
  rows: DEALS.map((d) => ({ ...head(d, me, me === "Rachel"), ended: d.to < SAMPLE_TODAY, tasks: d.tasks, minutes: [], pics: d.photos.slice(0, 4).map((f) => file(f.k)) }))
});
function sampleCampaign(code, me = "Rachel") {
  const d = DEALS.find((x) => x.id === code);
  const board2 = sampleBoard(me);
  const people = rowsOf(board2.team);
  const stages2 = rowsOf(board2.stages).map((s) => ({ ...s, who: people.find((p) => p.id === s.owner)?.first ?? null }));
  return {
    ...head(d, me, me === "Rachel"),
    rev: 1,
    updatedAt: at3(d.made[0]),
    today: SAMPLE_TODAY,
    files: d.photos.map((f) => ({ id: f.id, lib: null, name: f.n, path: file(f.k), preview: file(f.k), size: 2048, mime: "image/jpeg", by: d.made[1], at: at3(d.made[0]) })),
    tasks: d.tasks.flatMap((t) => rowsOf(board2.projects).filter((p) => p.id === t).map((p) => ({ ...p, stages: stages2.filter((s) => s.project === t) }))),
    minutes: []
  };
}
var sampleCampKit = () => ({
  today: SAMPLE_TODAY,
  subs: subs.map((s) => ({ id: s.id, code: s.code, name: s.name })),
  holidays: [{ day: "2026-12-25", name: "Christmas" }, { day: "2027-02-06", name: "Chinese New Year" }],
  models: Object.entries(GOODS).flatMap(([co, [, list3]]) => list3.map(([id2, name, cat, pic]) => ({ sub: coOf(co).id, id: `model:${id2}`, name, kind: ERP[cat] ?? cat, pic: pic ? `/files/marketing/${pic}` : null }))),
  typed: [{ sub: coOf("Houzs Century").id, name: "Queen mattresses" }, { sub: coOf("Houzs Century").id, name: "King mattresses" }]
});

// src/test/mkt-sample-newtask.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { join as join4 } from "node:path";

// src/lib/marketing/library.ts
var LIB_MAX_BYTES = 2 * 1024 * 1024 * 1024;
var READ_BYTES = 20 * 1024 * 1024;
var ZIP_MAX_BYTES = 1024 * 1024 * 1024;

// src/lib/marketing/campaigns.ts
var CAMP_KINDS = [
  { v: "promotion", name: "Promotion", icon: "tag" },
  { v: "launch", name: "Launch", icon: "rocket" },
  { v: "fair", name: "Fair", icon: "store" },
  { v: "festive", name: "Festive", icon: "party" },
  { v: "branding", name: "Branding", icon: "star" }
];
var OFFER_KINDS = [
  { v: "discount", name: "Discount", icon: "offer" },
  { v: "gift", name: "Gift", icon: "gift" },
  { v: "voucher", name: "Voucher", icon: "ticket" },
  { v: "other", name: "Other", icon: "text" }
];
var kindOf2 = (v) => CAMP_KINDS.find((k) => k.v === v) ?? CAMP_KINDS[0];
var giveOf = (v) => OFFER_KINDS.find((k) => k.v === v) ?? OFFER_KINDS[0];
var isObj4 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str2 = (v) => typeof v === "string" ? v : "";
var day2 = (v) => /^\d{4}-\d{2}-\d{2}/.test(str2(v)) ? str2(v).slice(0, 10) : "";
var num = (v) => v === null || v === void 0 || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
var strings = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
function campOf(c) {
  const co = isObj4(c.co) ? c.co : {};
  return {
    id: str2(c.id),
    code: str2(c.code),
    sub: str2(c.sub),
    co: { code: str2(co.code), name: str2(co.name) || str2(co.code) },
    kind: kindOf2(c.kind).v,
    name: str2(c.name),
    theme: str2(c.theme),
    products: rowsOf(c.products).filter((p) => str2(p.name)).map((p) => ({ ...str2(p.id) ? { id: str2(p.id) } : {}, name: str2(p.name), ...str2(p.cat) ? { cat: str2(p.cat) } : {} })),
    offers: rowsOf(c.offers).filter((o) => str2(o.id)).map((o) => ({ id: str2(o.id), kind: giveOf(o.kind).v, text: str2(o.text), value: num(o.value), stock: num(o.stock), min: num(o.min) })),
    from: day2(c.from),
    until: day2(c.until),
    by: calledName(str2(c.by)),
    madeAt: str2(c.madeAt),
    mine: c.mine === true
  };
}
function campaignsFromRow(v) {
  const all3 = isObj4(v) ? v : {};
  return { today: day2(all3.today), rows: rowsOf(all3.rows).map((c) => ({ ...campOf(c), tasks: strings(c.tasks), minutes: strings(c.minutes), pics: strings(c.pics) })) };
}
var noOffer = (o) => !o.text.trim() && (o.kind !== "voucher" || o.value === null && o.stock === null && o.min === null);
var offersOf = (c) => c.offers.filter((o) => !noOffer(o));
function campLine({ project: p, stages: stages2 }, now2) {
  const stand = taskStand(p, stages2, now2);
  const done = stand.lane === "done";
  const s = p.status === "active" && !isSeries(p) ? stages2.find((x) => x.idx === p.cur) : void 0;
  const due = done ? p.doneAt ? officeTime(p.doneAt).format("YYYY-MM-DD") : p.dueOn : s?.dueOn ?? p.dueOn;
  return { id: p.id, code: p.trackId, name: p.title, stage: done ? "" : s?.name ?? "", who: done ? "" : s?.who ?? "", due: due ?? "", day: due ? shortDay(due) : "", done, stand };
}
function taskPicks(board2, now2) {
  const ix = indexBoard(board2);
  const running = new Set(board2.projects.flatMap((p) => p.series && p.status !== "done" && p.status !== "cancelled" ? [p.series] : []));
  return board2.projects.filter((p) => p.status !== "cancelled" && !(isSeries(p) && (p.status === "done" || running.has(p.id)))).map((p) => {
    const who = (id2) => {
      const x = ix.person(id2);
      return x ? calledName(x.first || x.full) : "";
    };
    const line = campLine({ project: p, stages: ix.stagesOf(p.id).map((s) => ({ ...s, who: who(s.owner) })) }, now2);
    const sub = ix.sub(p.sub);
    return {
      id: p.id,
      code: p.trackId,
      name: p.title,
      co: sub ? { code: sub.code, name: sub.name } : null,
      due: line.due,
      done: line.done,
      line,
      find: [p.trackId, sub?.name, line.stage, line.who, line.stand.says].filter(Boolean).join(" ")
    };
  });
}
var campFinds = (c) => ["campaign", c.code, kindOf2(c.kind).name, c.theme, ...c.products.map((p) => p.name), ...offersOf(c).map((o) => `${o.text} ${giveOf(o.kind).name}`)].join(" ");

// src/lib/marketing/work-list.ts
var calledBy = (p) => p ? calledName(p.first || p.full) : "";
var IN_HAND = ["new", "todo", "way", "back"];
var inHand = (s) => IN_HAND.includes(s.lane);
function mktMates(board2) {
  const now2 = /* @__PURE__ */ new Date(0);
  const ix = indexBoard(board2);
  const load = /* @__PURE__ */ new Map();
  const add = (id2) => {
    if (id2) load.set(id2, (load.get(id2) ?? 0) + 1);
  };
  const open = new Map(board2.projects.filter((p) => p.status === "active" && !isSeries(p)).map((p) => [p.id, p]));
  for (const p of open.values()) {
    const s = ix.stagesOf(p.id).find((x) => x.idx === p.cur);
    if (s && inHand(taskStand(p, [s], now2))) add(s.owner);
  }
  for (const t of board2.subtasks) if (open.has(t.project) && inHand(subtaskStand(t, now2))) add(t.assignee);
  return board2.team.map((p) => ({ id: p.id, name: calledBy(p), hue: personHue(p.id), load: load.get(p.id) ?? 0, login: !!p.user })).sort((a, b) => a.name.localeCompare(b.name));
}

// src/test/mkt-sample-newtask.ts
var SAMPLE_FLOWS = JSON.parse(readFileSync4(join4(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/workflows.json"), "utf8")).rows;
var FIELD = {
  text: { type: "Text", ask: "text" },
  table: { type: "Table" },
  file: { type: "File", ask: "file" },
  link: { type: "Text", ask: "link" },
  photo: { type: "File", ask: "photo" },
  video: { type: "File", ask: "video" },
  tick: { type: "Checkbox" },
  date: { type: "Date" },
  place: { type: "Text", ask: "place" }
};
var sidOf = (w, i) => `s${w.id}${i}stage`;
function sampleFlowDoc(w) {
  return {
    stages: w.stages.map((s, i) => ({
      sid: sidOf(w, i),
      name: s.name,
      dept: "",
      who: { mode: "assign", cands: [sampleStaff(s.who)] },
      sla: s.days,
      appr: s.ok.map((n2) => ({ ids: [n2 === "PIC" ? "pic" : sampleStaff(n2)], rule: "any" })),
      split: false,
      back: null,
      picText: ""
    })),
    canvas: { req: { pic: true }, sections: w.stages.flatMap((s, i) => s.todo.length ? [{
      id: `x${w.id}${i}`,
      emoji: "\u{1F3AF}",
      title: s.name,
      stage: sidOf(w, i),
      locked: false,
      req: true,
      pic: true,
      fields: s.todo.map(([kind, label, , table], k) => ({
        id: `f${w.id}${i}${k}`,
        label,
        ...FIELD[kind],
        stage: sidOf(w, i),
        req: true,
        pic: true,
        ...table ? {
          cols: [{ id: `rowhead${w.id}${i}${k}`, name: "Part", type: "Text", stage: sidOf(w, i), req: false, pic: true }, ...table.cols.map((name, c) => ({ id: `k${w.id}${i}${k}${c}`, name, type: "Text", stage: sidOf(w, i), req: true, pic: true }))],
          rows: table.rows.map((r) => [r, ...table.cols.map(() => "")])
        } : {}
      }))
    }] : []) }
  };
}
var idOf3 = (n2) => `00000000-0000-4000-9000-${String(n2 + 1).padStart(12, "0")}`;
var sampleFlowId = (name) => idOf3(SAMPLE_FLOWS.findIndex((w) => w.name === name));
var sampleWorkflows = () => ({
  categories: [],
  groups: [],
  workflows: SAMPLE_FLOWS.map((w, n2) => {
    const doc = sampleFlowDoc(w);
    return { id: idOf3(n2), categoryId: "", action: w.name, tname: "Standard", icon: w.icon, rev: 1, version: 1, changed: false, live: 0, inUse: n2 < 3, promise: null, draft: doc.stages, canvas: doc.canvas };
  })
});
function sampleNewTask(over2 = {}) {
  const board2 = sampleBoard();
  const load = new Map(mktMates(boardFromRow(board2)).map((m) => [m.id, m.load]));
  return {
    today: SAMPLE_TODAY,
    me: sampleStaff("Rachel"),
    team: board2.team.map((p) => ({ id: p.id, first: p.first, full: p.full, title: p.title, load: load.get(p.id) ?? 0, login: true })),
    subs: board2.subs.map((s) => ({ id: s.id, code: s.code, name: s.name, pic: s.code === "CAR" ? "Kelvin" : null, whatsapp: s.code === "CAR" ? "012-345 6789" : null, pic2: null, whatsapp2: null })),
    workflows: SAMPLE_FLOWS.map((w, n2) => ({ id: idOf3(n2), version: 1, category: w.name, name: "Standard", icon: w.icon, ...sampleFlowDoc(w) })),
    drafts: [],
    from: null,
    ...over2
  };
}

// src/test/mkt-sample-library.ts
import { readFileSync as readFileSync5 } from "node:fs";
import { join as join5 } from "node:path";
var BOOK = JSON.parse(readFileSync5(join5(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/library.json"), "utf8"));
var sampleId = (key) => {
  const hex = [...key].map((c) => /[0-9a-f]/.test(c) ? c : (c.charCodeAt(0) % 16).toString(16)).join("");
  return `${hex.slice(0, 8).padEnd(8, "0")}-0000-4000-8000-${hex.slice(8).padEnd(12, "0").slice(0, 12)}`;
};
var FIRMS = {
  n2990: { code: "2990", dot: "rgb(238 108 53)", cover: "f055", at: 72, book: "f082" },
  carres: {
    code: "CAR",
    dot: "rgb(206 38 84)",
    cover: "f078",
    at: 62,
    book: "f085",
    vision: "\u642C\u65B0\u5BB6\uFF0C\u53EA\u9700\u4ED8\u9996\u4ED8\u548C\u88C5\u4FEE\u6B3E\uFF1B\u5168\u5C4B\u5BB6\u5177\u548C\u7535\u5668\uFF0C\u6BCF\u6708 RM1,000 \u4EE5\u5185\u641E\u5B9A\u3002",
    mission: "\u5BB6\u662F\u653E\u677E\u7684\u6E2F\u6E7E\uFF0C\u4E0D\u8BE5\u88AB\u73B0\u91D1\u6D41\u62D6\u7D2F\u3002\u5B9A\u671F\u4E0A\u95E8\u7EF4\u62A4\uFF0C\u8BA9\u5BB6\u4E00\u76F4\u5E72\u51C0\u3001\u5065\u5EB7\u3002"
  },
  dream: { code: "DC", dot: "rgb(178 142 28)", cover: "f046", at: 10, book: "f088" },
  hookka: { code: "HK", dot: "rgb(44 142 88)", cover: "f108", at: 70, book: "f090" },
  century: { code: "HC", dot: "rgb(44 104 196)", cover: "f105", at: 60, book: "f092" },
  conts: { code: "CONTS", dot: "rgb(132 84 196)", cover: "f111", at: 55, book: "f094" },
  lumen: { code: "LUME", dot: "rgb(20 142 152)" }
};
var TASKS3 = {
  "MKT-CAR-2612-003-D03": ["Image post 3/4", "carres"],
  "TSK-CAR-2612-014": ["CNY sofa subscription reels", "carres"],
  "MKT-CAR-2612-003-D05": ["Reels 1/2", "carres"],
  "MKT-CAR-2612-003-D02": ["Image post 2/4", "carres"],
  "TSK-2990-2612-009": ["Outlet year-end clearance banner", "n2990"],
  "TSK-DC-2612-004": ["Before / after reno video", "dream"],
  "TSK-HC-2612-018": ["Mattress fair lead ads", "century"],
  "TSK-HC-2612-021": ["Mid Valley fair booth backdrop", "century"],
  "TSK-HK-2612-006": ["Bed frame product photos", "hookka"],
  "TSK-CONTS-2612-003": ["Host sign-up landing visuals", "conts"],
  "MKT-CAR-2612-003-D01": ["Image post 1/4", "carres", 1],
  "TSK-CAR-2612-011": ["Subscription price card refresh", "carres", 1],
  "TSK-2990-2612-005": ["Google review QR standee", "n2990", 1]
};
var USUAL = [["Character", 340], ["Brand", 300], ["Product photos", 55], ["Ads & posters", 235], ["Video", 20], ["Storyboard", 195], ["Campaign", 150]];
var coId = (key) => `co-${FIRMS[key].code}`;
var hue = (n2) => `oklch(0.62 0.13 ${n2})`;
var dirs = BOOK.dirs.filter((d) => d[2]).map(([id2, name, up, h]) => ({ key: id2, id: sampleId(id2), name, up, color: hue(h ?? 250) }));
var firmOf = (dir) => dir.split(".")[0];
var inside = (dir, of2) => dir === of2 || dirs.some((d) => d.key === dir && inside(d.up, of2));
var said = (dir) => {
  const d = dirs.find((x) => x.key === dir);
  return d ? `${said(d.up)} ${d.name}` : BOOK.dirs.find((x) => x[0] === dir)?.[1] ?? "";
};
var KIND2 = { I: "photo", logo: "photo", V: "video", link: "link" };
var all2 = BOOK.files.map(([key, name, dir, by, day5, ext, picture2, look, shape, uses], n2) => {
  const kind = KIND2[look] ?? (ext === "zip" ? "zip" : "paper");
  const mark = look === "logo" && { n2990: "2990", carres: "car", dream: "dc", century: "hc", conts: "conts" }[firmOf(dir)];
  const drawn = picture2 || (mark ? `mark-${mark}.png~cut.webp` : "");
  const [see, words] = BOOK.reads[key] ?? [];
  const reads = kind === "paper" ? { ...words ? { text: words } : {} } : { ...see ? { shows: see } : {}, ...words ? { words } : {} };
  const need = { photo: "shows", video: "script", link: "inside", zip: "inside", paper: "text" }[kind];
  return {
    key,
    dir,
    gone: false,
    row: {
      id: sampleId(key),
      folder: dirs.find((d) => d.key === dir).id,
      name,
      kind,
      path: kind === "link" ? null : `library/${sampleId(key)}/${picture2 && kind === "photo" ? picture2 : `${name.replace(/[^\w]+/g, "-")}.${ext}`}`,
      url: kind === "link" ? "https://drive.google.com/drive/folders/sample" : null,
      preview: drawn ? `library/${sampleId(key)}/${drawn}` : null,
      look: drawn ? `library/${sampleId(key)}/${drawn}` : null,
      shape,
      size: 18e4 + n2 * 1e3,
      mime: "",
      by,
      at: `${day5}T${String(10 + Math.floor(n2 / 60)).padStart(2, "0")}:${String(n2 % 60).padStart(2, "0")}:00+08:00`,
      known: !!reads[need],
      asked: true,
      gone: null,
      uses: uses.filter((u) => u[0] === "task").map(([, t]) => ({ id: t, track: t, title: TASKS3[t]?.[0] ?? t, open: !TASKS3[t]?.[2] }))
    },
    reads
  };
});
var newest = (a, b) => b.row.at.localeCompare(a.row.at) || a.key.localeCompare(b.key);
var face = ({ row }) => ({ id: row.id, kind: row.kind, preview: row.preview, path: row.path, at: row.at, shape: row.shape });
function sampleLibTree({ gone = [] } = {}) {
  const live = all2.filter((f) => !gone.includes(f.key));
  return {
    today: "2026-12-24",
    subs: Object.entries(FIRMS).map(([key, b]) => {
      const cover = live.find((f) => f.key === b.cover);
      const book = live.find((f) => f.key === b.book);
      return {
        id: coId(key),
        code: b.code,
        name: BOOK.dirs.find((d) => d[0] === key)[1],
        dot: b.dot,
        client: key === "lumen",
        logo: null,
        wide: null,
        vision: b.vision ?? "",
        mission: b.mission ?? "",
        cover: cover ? { file: cover.row.id, path: cover.row.look, at: b.at } : null,
        book: book?.row ?? null,
        empty: key === "lumen"
      };
    }),
    folders: dirs.map((d) => {
      const own = live.filter((f) => f.dir === d.key).sort(newest);
      const up = dirs.find((x) => x.key === d.up);
      return {
        id: d.id,
        sub: coId(firmOf(d.key)),
        parent: up?.id ?? null,
        name: d.name,
        color: up?.color ?? d.color,
        tasks: false,
        n: own.length,
        last: own[0]?.row.at ?? null,
        faces: [...own].sort((a, b) => Number(!a.row.preview) - Number(!b.row.preview) || newest(a, b)).slice(0, 3).map(face)
      };
    }),
    usual: USUAL.map(([name, h]) => ({ name, color: hue(h) })),
    bin: gone.reduce((n2, key) => {
      const co = coId(firmOf(all2.find((f) => f.key === key).dir));
      return { ...n2, [co]: (n2[co] ?? 0) + 1 };
    }, {}),
    shares: [],
    tasks: Object.entries(TASKS3).filter(([, t]) => !t[2]).map(([track, [title2, co]]) => ({ id: track, track, title: title2, sub: coId(co) }))
  };
}
function sampleLibList(ask, { gone = [] } = {}) {
  const live = all2.filter((f) => !gone.includes(f.key));
  const firm = Object.keys(FIRMS).find((k) => coId(k) === ask.sub);
  const at9 = dirs.find((d) => d.id === ask.folder)?.key;
  const rows = (list3, full = false) => list3.map((f) => ({ ...f.row, ...gone.includes(f.key) ? { gone: "2026-12-20T10:00:00+08:00" } : {}, ...full ? { reads: f.reads } : {} }));
  if (ask.in === "ids") return { total: ask.ids?.length ?? 0, others: 0, files: rows(all2.filter((f) => ask.ids?.includes(f.row.id)), true) };
  if (ask.in === "bin") {
    const list3 = all2.filter((f) => gone.includes(f.key) && (!firm || firmOf(f.dir) === firm));
    return { total: list3.length, others: 0, files: rows(list3), folders: [] };
  }
  const words = (ask.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hit = live.filter((f) => {
    const text = `${f.row.name} ${said(f.dir)} ${f.row.kind} ${f.row.path ?? ""} ${Object.values(f.reads).join(" ")}`.toLowerCase();
    return (!ask.kinds || ask.kinds.includes(f.row.kind)) && (!at9 || (ask.in === "folder" ? f.dir === at9 : inside(f.dir, at9))) && (ask.in === "find" || !firm || firmOf(f.dir) === firm) && (ask.in !== "missing" || !f.row.known) && words.every((w) => text.includes(w));
  });
  const mine = hit.filter((f) => !firm || firmOf(f.dir) === firm);
  const v = (f) => ask.sort === "name" ? f.row.name.toLowerCase() : ask.sort === "kind" ? f.row.kind === "paper" || f.row.kind === "zip" ? String(f.row.path).split(".").pop() : f.row.kind : ask.sort === "by" ? f.row.by : f.row.at;
  const way = ask.down === false ? 1 : -1;
  mine.sort((a, b) => (v(a) < v(b) ? -way : v(a) > v(b) ? way : 0) || newest(a, b));
  const from = ask.from ?? 0;
  return { total: mine.length, others: hit.length - mine.length, files: rows(mine.slice(from, from + (ask.take ?? 200)), ask.full) };
}

// src/test/mkt-sample-tracking.ts
import { readFileSync as readFileSync6 } from "node:fs";
import { join as join6 } from "node:path";

// src/lib/marketing/range.ts
var daysLong = ({ from, to }) => daysBetween(from, to) + 1;
var monthEnd = (d) => addDays(addMonths(d, 1), -1);
function sayDays({ from, to }, today) {
  const year = (d) => today && d.slice(0, 4) !== today.slice(0, 4) ? ` ${d.slice(0, 4)}` : "";
  const say = (d) => `${+d.slice(8, 10)} ${MONTH_SHORT[+d.slice(5, 7) - 1]}`;
  if (from === to) return say(to) + year(to);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${+from.slice(8, 10)} \u2013 ${say(to)}${year(to)}`;
  return `${say(from)}${from.slice(0, 4) === to.slice(0, 4) ? "" : year(from)} \u2013 ${say(to)}${year(to)}`;
}
var sayDay = (d, today) => sayDays({ from: d, to: d }, today);
var isMonth = ({ from, to }, today) => from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && (to === today || to === monthEnd(to));
function daysBefore(days, first2) {
  const { from, to } = days;
  let was;
  if (from.endsWith("-01")) {
    const months = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + +to.slice(5, 7) - +from.slice(5, 7) + 1;
    const last2 = monthEnd(addMonths(to, -months));
    const same = addDays(addMonths(to, -months), +to.slice(8, 10) - 1);
    was = { from: addMonths(from, -months), to: to === monthEnd(to) || same > last2 ? last2 : same };
  } else {
    was = { from: addDays(from, -daysLong(days)), to: addDays(from, -1) };
  }
  return was.from < first2 ? null : was;
}
function barsOf(days, today, first2) {
  const { from, to } = days;
  const long = daysLong(days);
  const unit = long <= 14 || long <= 31 && !isMonth(days, today) ? "day" : long <= 62 ? "week" : "month";
  const bar = (a, end, word) => {
    const b = end > today ? today : end;
    const inside2 = daysBetween(a > from ? a : from, b < to ? b : to) + 1;
    const open = end > today || unit === "day" && a === today;
    return { from: a, to: b, end, word, name: sayDays({ from: a, to: b }, today), lit: inside2 > (unit === "week" && !open ? 3 : 0), open };
  };
  if (unit === "month") {
    const list4 = [];
    const six = addMonths(to, -5);
    for (let m = addMonths(from, 0) < six ? addMonths(from, 0) : six; m <= to; m = addMonths(m, 1)) {
      if (monthEnd(m) >= first2) list4.push(bar(m, monthEnd(m), MONTH_SHORT[+m.slice(5, 7) - 1]));
    }
    return { unit, thin: false, list: list4 };
  }
  const step = unit === "day" ? 1 : 7;
  let last2 = unit === "day" ? to : mondayOf(to);
  if (unit === "week" && to !== today && daysBetween(last2, to) < 3) last2 = addDays(last2, -7);
  const n2 = unit === "day" ? Math.max(7, long) : Math.max(8, Math.ceil((daysBetween(mondayOf(from), last2) + 1) / 7));
  const starts = Array.from({ length: n2 }, (_, i) => addDays(last2, step * (i - n2 + 1))).filter((d) => addDays(d, step - 1) >= first2);
  if (!starts.length) starts.push(unit === "day" ? from : mondayOf(from));
  while (starts.length < n2 && addDays(starts[starts.length - 1], step) <= today) starts.push(addDays(starts[starts.length - 1], step));
  const thin = unit === "day" && n2 > 14;
  const named = starts.filter((d, i) => !thin || mondayOf(d) === d || i === 0 && daysBetween(d, mondayOf(addDays(d, 7))) > 2);
  const list3 = starts.map((d) => {
    const i = named.indexOf(d);
    const word = i < 0 ? "" : i === 0 || d.slice(5, 7) !== named[i - 1].slice(5, 7) ? sayDay(d) : String(+d.slice(8, 10));
    return bar(d, addDays(d, step - 1), word);
  });
  return { unit, thin, list: list3 };
}
var DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
function daysFromWord(word, today, first2) {
  const [a, b = a] = (word ?? "").split("~");
  const real = (d) => DAY.test(d) && addDays(d, 0) === d;
  if (!real(a) || !real(b)) return null;
  const [from, to] = a <= b ? [a, b] : [b, a];
  if (to < first2 || from > today) return null;
  return { from: from < first2 ? first2 : from, to: to > today ? today : to };
}
function daysToOpen({ asked: asked2, kept, today, first: first2, usual }) {
  const [day5, word] = (kept ?? "").split("|");
  const month = addMonths(today, 0);
  return daysFromWord(asked2, today, first2) ?? (day5 === today ? daysFromWord(word, today, first2) : null) ?? usual ?? { from: month < first2 ? first2 : month, to: today };
}

// src/lib/marketing/tracking.ts
function trackRuns(word, today, first2) {
  const open = daysToOpen({ asked: word, today, first: first2 });
  const days = daysLong(open) > 1800 ? { from: addDays(open.to, -1799), to: open.to } : open;
  return { days, was: daysBefore(days, first2), bars: barsOf(daysLong(days) <= 31 ? { from: addDays(days.to, -48), to: days.to } : days, today, first2) };
}

// src/test/mkt-sample-tracking.ts
var ROWS = JSON.parse(readFileSync6(join6(process.cwd(), "src/test/mkt-sample-tracking.json"), "utf8"));
var sampleTrackRow = (co = null) => structuredClone(ROWS[co ?? "all"]);
var SAMPLE_RUNS = trackRuns(null, SAMPLE_TODAY, "2026-10-01");

// src/lib/supabase/read-only.ts
var READS_WHILE_VIEWING_AS = /* @__PURE__ */ new Set([
  // STABLE in the database (2026-10-11):
  // People's invite links not used yet (mig 20261016170000): STABLE, reading only.
  "account_invite_states",
  // Whether one's own account may connect an AI agent (mig 20261224200000): STABLE.
  "ai_connector_mine",
  // Sub-departments per person (mig 20261016180000): STABLE — the caller's reach, a person's window.
  "my_sub_department_reach",
  "person_sub_department_reach",
  // Fixed assets (mig 20261124100000): STABLE — the classes, the register, the lines, what was posted.
  "fa_read",
  // The Sales & Marketing Report (mig 20261210200000): STABLE — who reads which branch, the report's data.
  "report_scope",
  "report_read",
  "report_erp_read",
  "report_products_read",
  // The CRM's brands per person (mig 20261117160000): STABLE — a person's window.
  "person_crm_brands",
  // What the CRM's screens ask every 5 seconds — has anything changed, and what (mig 20261225050500): all STABLE.
  "crm_pulse",
  "crm_contacts_since",
  "crm_messages_since",
  "crm_events_since",
  "crm_contacts_seen",
  // …and The Conts ERP's orders its sales figures are (mig 20261226060000): STABLE; IR's and DC's Insight reads its own.
  "crm_sales_orders",
  "member_conts_orders",
  // A number's or Page's sub-department (mig 20261124210000): STABLE — whose templates a chat's template sheet lists.
  "crm_sub_of",
  // Lead View's outlets per person (mig 20261119200000): STABLE — a person's window.
  "person_lead_outlets",
  "ar_account_code_for",
  "ar_account_for_invoice",
  "audit_changes",
  "audit_overview",
  "bank_gl_codes",
  "bridge_mirror_slices",
  "bridge_ref_flags",
  "build_hr_cost_submission_payload",
  "calculate_dept_np",
  "claim_payment_queue",
  "comm_home_sub_department",
  "comm_staff_can_recruit",
  "commission_order_period_locked",
  "crm_can_reply",
  "crm_my_can",
  "crm_people",
  "crm_up_next",
  "current_actions",
  "current_permissions",
  "current_sensitive_fields",
  "current_tabs",
  "dashboard_summary",
  "department_modes",
  "dept_invoice_settlements",
  "director_private_fields",
  "erp_feed_month_closed",
  "erp_sync_ignored_agents",
  "erp_sync_sub_department",
  "erp_sync_unmatched_agents",
  "get_dept_opex_rows",
  "get_director_advance_opening_balance",
  "get_director_ctc_by_company",
  "get_hr_cost_submissions_list",
  "get_hr_cost_summary",
  "get_payroll_accrual_totals",
  "get_payroll_accrual_totals_for",
  "get_payroll_breakdown_by_pool",
  "get_payroll_funding_paid",
  "get_staff_billing_allocation",
  "get_staff_own_share_allocation",
  // Payroll cost moved to another department (mig 20261103200000): STABLE, reading only.
  "get_staff_dept_moves_allocation",
  "get_payroll_moves_summary",
  "get_submitted_hr_summary",
  "gl_net_by_account",
  "hr_dashboard_summary",
  "lookup_eis",
  "lookup_epf",
  "lookup_pcb",
  "lookup_socso",
  "member_admin_brand_weeks",
  "member_admin_claim_settings",
  "member_admin_request_facts",
  "member_admin_snapshot",
  "member_capacity_of",
  "member_catalogue",
  "member_memo_reads",
  "member_sub_department_requests",
  "member_waiting_form",
  "member_waiting_transfer",
  "next_staff_code",
  // Payments › Payment request: a member claim's invoice (mig 20261029160000) — STABLE, reading only.
  "finance_member_claim_invoice",
  // …and the staff's own requests (mig 20261029180000): the window's lists, one's own, a file's path, Finance's list — STABLE.
  "payment_request_context",
  "my_payment_requests",
  "payment_request_file",
  "payment_requests_for_finance",
  // …a department's approver's (mig 20261029200000): their department's requests, the number waiting — STABLE.
  "payment_requests_for_approval",
  "payment_requests_waiting_count",
  // Member services › Food claim (mig 20261013150000).
  "member_admin_food_claim",
  "member_admin_transport_claim",
  // The replacement list's form (mig 20261011130000).
  "member_replacement_form",
  // Documentation (mig 20261011070000): the page's read, a file's path, a member's documents.
  "hr_documentation",
  "hr_documentation_file",
  "member_documents",
  // …and the Data center's own folders and files, and one's path (mig 20261012220000).
  "hr_drive",
  "hr_drive_file",
  // …the letter types People's forms offer beside the employment status (mig 20261025052000): STABLE, reading only.
  "hr_letter_type_choices",
  // …Publish › Preview and a memo's file (mig 20261012210000): both STABLE, reading only.
  "hr_memo_preview",
  "memo_attachment",
  // …a letter's signature, and one's own on a memo (mig 20261021013000): both STABLE, reading only.
  "hr_letter_signature",
  "my_memo_signature",
  // …and, the Revenue app's View as, one member's (mig 20261011110000) — Company and Personal since mig 20261014190000.
  "member_documents_of",
  "my_documents_of",
  // Hiring (round 2): the board and where a file is — and the Talent Bank's folders (mig 20261013030000).
  "hiring_board",
  "hiring_file_path",
  "hiring_bank",
  // HOUZS Venture's director share — the grid's month (mig 20261013170000): STABLE.
  "director_hv_share_of",
  // The Revenue app's CRM chat button — one's own chats' unread (mig 20261014120000): STABLE.
  "crm_my_unread",
  // IT support (mig 20261021020100): one's own requests, the desk's, a file's path — all STABLE.
  "my_it_requests",
  "it_requests_desk",
  "it_request_file",
  // Exact notification detail, including older than either list (mig 20261021030000): STABLE, reading only.
  "it_request_get",
  // The Revenue app's Free test and Library (mig 20261117010000): the tests, one to take, the Library — and the writers'
  // list, one test with its answers, its scores — all STABLE.
  "rev_tests_mine",
  "rev_test_take",
  "rev_library",
  "rev_tests_admin",
  "rev_test_admin",
  "rev_test_results",
  // …an attempt with its marks, and what waits for marking (2026-11-17) — STABLE.
  "rev_test_attempt",
  "rev_tests_to_mark",
  // Marketing's view (mig 20261023214100): its board, sidebar, search and one's own notices — all STABLE.
  "mkt_board",
  "mkt_shell",
  "mkt_search",
  "mkt_notices",
  "mkt_space_work",
  // Marketing's task page (mig 20261023234000): one project, its stages' work and trail — STABLE.
  "mkt_project",
  // Marketing's Workflow Builder (mig 20261023235500): the templates, their drafts and versions — STABLE.
  "mkt_workflows",
  // Marketing's shared option lists (mig 20261025191000): every list by its name — STABLE.
  "mkt_option_lists",
  // Marketing's Meeting Minutes (migs 20261220120000, 20261227060000): every minutes written, in one list, and one whole — STABLE.
  "mkt_minutes_list",
  "mkt_minutes_whole",
  // Marketing's finished tasks and its Ideation Bank (mig 20261220180000) — STABLE.
  "mkt_done_tasks",
  "mkt_ideas_list",
  "mkt_contents_list",
  "mkt_task_contents",
  // Marketing's campaigns (mig 20261227050000): the list, one whole, what one is made with — STABLE.
  "mkt_campaign_list",
  "mkt_campaign",
  "mkt_campaign_kit",
  // …and what else falls on a day of its Calendar (mig 20261227055000): minutes' dates, key dates, holidays — STABLE.
  "mkt_calendar",
  // Marketing's comments (mig 20261227040000): a page's conversations, how many are open on each page — STABLE.
  "mkt_talk",
  "mkt_talk_counts",
  // Marketing's products (mig 20261227110000): a company's list with its series, one product whole — STABLE.
  "mkt_product_list",
  "mkt_product",
  // Marketing's Performance › Products (mig 20261227120000): what the showrooms' visit logs say was bought, never by whom — STABLE.
  "mkt_perf_goods",
  // Marketing's Minutes Builder (mig 20261023235800): the minutes templates, their drafts and versions — STABLE.
  "mkt_minutes_templates",
  // Marketing's Product Builder (mig 20261023235900): the products, their prices and versions — STABLE.
  "mkt_products",
  // The Product Builder's Product List and quotations (mig 20261113100000), and the bell's question about them — STABLE.
  "mkt_quote_book",
  "mkt_quote_states",
  // Marketing's product projects (mig 20261024002000): the products on sale, a product project's page — STABLE.
  "mkt_product_picker",
  "mkt_product_project",
  // New Project's drafts (mig 20261025211000): the login's own list, and one with its form — STABLE.
  "mkt_new_drafts",
  "mkt_new_draft",
  // New Project's meeting minutes (mig 20261025221000): the templates published — STABLE.
  "mkt_minutes_picker",
  // New Project's workflow templates (mig 20261224100000): the ones published — STABLE.
  "mkt_workflow_picker",
  // New Task's window (mig 20261227030000): the companies, the team, the workflows saved, one's own drafts — STABLE.
  "mkt_new_task",
  // A Marketing subsidiary's page (mig 20261024005000): its projects' newest trail lines — STABLE.
  "mkt_sub_feed",
  // …and its own key dates (mig 20261025235500) — STABLE.
  "mkt_key_dates",
  // A Marketing project's Ads report (mig 20261025235800): its setup and reports, the CRM's ads to pick, what the CRM
  // counts for them — STABLE.
  "mkt_ads_page",
  "mkt_ads_choices",
  "mkt_ads_crm",
  // A Marketing project's formal log (mig 20261024006000): every line of its trail — STABLE.
  "mkt_project_log",
  // Marketing's Library (mig 20261227090000): its companies and their folders; its files, 200 at a time — STABLE.
  "mkt_lib_tree",
  "mkt_lib_list",
  // A Marketing task's files from the Library (mig 20261024007400) — STABLE.
  "mkt_task_library",
  // My Space's own side (mig 20261024007500): the caller's own space — STABLE.
  "mkt_space",
  // The pet's levels (mig 20261025037000): the caller's own pet in numbers — STABLE.
  "mkt_pet",
  // The Working Buddies (mig 20261224170000): one's own choice and the work they see — STABLE.
  "mkt_buddy",
  // The lobby and a visit (mig 20261025038000): the roster's pets, a teammate's space — STABLE.
  "mkt_lobby",
  "mkt_space_of",
  // The buddies' Home (mig 20261227130000): one's own and each colleague's, as they stand — STABLE.
  "mkt_homes",
  // The chat (mig 20261025039000): one's chats, a thread — STABLE.
  "mkt_chat_list",
  "mkt_chat_thread",
  // Replace Person (mig 20261025036000): who stands where, one person's places — STABLE.
  "mkt_replace_people",
  "mkt_replace_places",
  // The Tracking Dashboard (mig 20261227080000): everybody's figures and what is in hand — STABLE.
  "mkt_tracking",
  // Billing (migs 20261025121000, 20261227100000): what each company buys, by month; an outside client's billing details — STABLE.
  "mkt_bill_book",
  "mkt_client_bill",
  // What Finance's import would bring in (mig 20261026023000) — STABLE; the Invoice hub reads it.
  "mkt_bill_import_preview",
  // Share order (mig 20261021150100): a bill's share sheet, one's own requests, Comm Cal's Requests — all STABLE.
  "member_share_order_context",
  "member_share_requests",
  "revenue_share_requests",
  // Not my order (mig 20261114210000): a bill's sheet, one's own requests, Comm Cal's Requests — all STABLE.
  "member_not_mine_context",
  "member_not_mine_requests",
  "revenue_not_mine_requests",
  // A bill's commission ratio (mig 20261127140500): the Adjust commission sheet — STABLE.
  "member_comm_ratio_context",
  // Whose sale (mig 20261031030000): Comm Cal's held bills — STABLE.
  "revenue_seller_checks",
  // Comm Cal › Tally (mig 20261112190000): every bill with its deposit day and the month a close released it — STABLE.
  "revenue_tally_orders",
  // Comm Cal › Tally › By sales order (mig 20261224110000): STABLE — what Houzs paid on each order.
  "revenue_houzs_commission",
  "conts_orders_overview",
  "conts_feeds",
  "payroll_batch_accrual_sums",
  "payroll_line_accounts",
  "payroll_month_closed",
  "payroll_month_status",
  "permission_history",
  "revenue_costing_gaps",
  "revenue_fair_calendar",
  "revenue_fair_calendar_moves",
  "revenue_month_orders",
  "revenue_payroll_adjustments",
  "revenue_possible_double_claims",
  "revenue_uncosted_products",
  "rnp_invoice_events",
  "staff_private_fields",
  "team_directory",
  // What a bill's special order charges (mig 20261112200000) — STABLE; Comm Cal's month and a bill's page read it for 2990s' KPI items.
  "sales_order_special_money",
  "team_org_chart",
  "venue_event_organiser_for_order",
  "view_as_people",
  // Admin › Meeting Rooms (mig 20261011090000):
  "meeting_rooms_range",
  "meeting_rooms_booking",
  "meeting_rooms_rooms",
  "meeting_rooms_people",
  // HR › Attendance (mig 20261015030200; att_file, the file a short link is made for — mig 20261015200000):
  "att_config",
  "att_month",
  "att_requests_list",
  "att_ledger",
  "att_register",
  "att_file",
  // Lead View (mig 20261016300200):
  "lead_config",
  "lead_inbox",
  "lead_inbox_ads",
  "lead_inbox_more",
  "lead_my_unread_marks",
  "lead_agent_brands",
  "lead_outlets",
  "lead_team",
  "lead_staff_directory",
  "lead_rule_of",
  "lead_ad_posts",
  "lead_labels",
  "lead_thread",
  "lead_list",
  "lead_leads",
  "lead_info",
  "lead_business_hours",
  "lead_reply_rules",
  "lead_follow_up_settings",
  "lead_library",
  "lead_data_files",
  "lead_data_folders",
  "lead_link_text",
  "lead_file_texts",
  "lead_quick_replies",
  "lead_pages",
  "lead_leave",
  "lead_ai_dismissed",
  "lead_ai_more",
  "lead_ai_earlier",
  "lead_ai_corrections",
  "lead_flows",
  "lead_auto_categories",
  "lead_knowledge",
  "lead_personas",
  "lead_campaigns",
  "lead_campaign_audience",
  "lead_consent",
  "lead_insight_more",
  "lead_ads",
  "lead_visits",
  "lead_overview",
  // Admin › Guest Link (mig 20261011091000):
  "guest_link_admin",
  "guest_link_legend",
  // VOLATILE, read to write nothing:
  "comm_effective_direct_line_limits",
  "commission_payroll_closed",
  "next_account_code",
  "revenue_pay_lines_closed",
  "revenue_pay_preview",
  // Who is being viewed — sets auth.uid() for its own four reads and puts it back:
  "view_as_person",
  // The access log records what is read, while viewing as too:
  "log_data_access"
]);

// src/test/mkt-sample-talk.ts
import { readFileSync as readFileSync7 } from "node:fs";
import { join as join7 } from "node:path";

// src/lib/marketing/talk.ts
var KEY_MAX = 200;
var fieldPart = (stage, i, label) => `f:${stage}:${i}:${label.replace(/\|/g, "/").slice(0, KEY_MAX)}`;
var filePart = (part, path) => `${part}|${/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(path)?.[0].toLowerCase() ?? path.split("/").at(-1)?.slice(-60) ?? ""}`;

// src/test/mkt-sample-talk.ts
var TALKS = JSON.parse(readFileSync7(join7(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/comments.json"), "utf8")).rows;
var uuid = (n2) => `0b5f1c3e-0000-4000-8000-${String(n2).padStart(12, "0")}`;
var at4 = (t) => `${t.replace(" ", "T")}:00+08:00`;
var isCampaign = (code) => code.startsWith("CMP-");
function partOf2(t) {
  if (t.at.startsWith("offer:")) return `offer:o${+t.at.slice(6) + 1}`;
  const [stageName2, label, photo] = t.at.slice(2).split("|");
  const stage = rowsOf(sampleTask(t.doc).stages).find((s) => s.name === stageName2);
  const field = fieldPart(Number(stage.idx), rowsOf(stage.spec.form).findIndex((f) => f.label === label), label);
  if (photo === void 0) return field;
  const file2 = rowsOf(stage.work.files).filter((f) => f.field === label)[+photo];
  return file2 ? filePart(field, String(file2.path)) : field;
}
var threadOf = (t, i, me) => ({
  id: uuid(i + 1),
  part: partOf2(t),
  name: t.name,
  x: t.x ?? null,
  y: t.y ?? null,
  quote: null,
  gone: null,
  doneAt: t.done ? at4(t.says[t.says.length - 1][1]) : null,
  doneBy: t.done ? t.says[0][0] : null,
  fresh: !!t.fresh && toldTo(t, me),
  says: t.says.map(([who, when, body], k) => ({
    id: uuid(100 * (i + 1) + k),
    by: sampleStaff(who),
    who,
    mine: who === me,
    body,
    names: rowsOf(sampleBoard().team).filter((p) => body.includes(`@${p.first}`)).map((p) => p.id),
    at: at4(when)
  }))
});
var toldTo = (t, who) => t.to === who || who === "Rachel";
var last = (t) => t.says[t.says.length - 1][1];
var of = (code) => TALKS.map((t, i) => ({ t, i })).filter((x) => x.t.doc === code).sort((a, b) => last(b.t).localeCompare(last(a.t)));
function sampleTalk(code, me = "Rachel") {
  const head2 = isCampaign(code) ? sampleCampaign(code, me) : sampleTask(code, me).project;
  return {
    doc: { kind: isCampaign(code) ? "campaign" : "task", id: head2.id, code, name: head2.name ?? head2.title },
    user: `login-${sampleStaff(me)}`,
    me: sampleStaff(me),
    people: rowsOf(sampleBoard(me).team).map((p) => ({ id: p.id, first: p.first, full: p.full, login: true })),
    threads: of(code).map((x) => threadOf(x.t, x.i, me))
  };
}
function sampleTalkCounts(me = "Rachel") {
  const open = TALKS.map((t, i) => ({ t, i })).filter((x) => !x.t.done);
  const mine = open.filter((x) => x.t.fresh && toldTo(x.t, me)).sort((a, b) => last(b.t).localeCompare(last(a.t)));
  return {
    rows: [...new Set(open.map((x) => x.t.doc))].map((doc) => {
      const here = open.filter((x) => x.t.doc === doc);
      return { doc, n: here.length, fresh: here.some((x) => mine.includes(x)), one: here.length === 1 ? uuid(here[0].i + 1) : null };
    }),
    unread: mine.length,
    news: mine.length ? {
      thread: uuid(mine[0].i + 1),
      code: mine[0].t.doc,
      page: sampleTalk(mine[0].t.doc, me).doc.name,
      name: mine[0].t.name,
      who: mine[0].t.says[0][0],
      words: mine[0].t.says[0][2],
      at: at4(last(mine[0].t))
    } : null
  };
}

// src/test/mkt-sample-calendar.ts
import { readFileSync as readFileSync8 } from "node:fs";
import { join as join8 } from "node:path";
var root2 = join8(process.cwd(), "docs/design_handoff_marketing_view_v2");
var MINUTES2 = JSON.parse(readFileSync8(join8(root2, "sample-data/minutes.json"), "utf8")).rows;
var FEASTS = JSON.parse(`{${(/feasts = \{([^}]*)\}/.exec(readFileSync8(join8(root2, "design/TotalTask.dc.html"), "utf8"))?.[1] ?? "").replace(/'/g, '"')}}`);
var COLOUR = {
  2990: "rgb(238 108 53)",
  CAR: "rgb(206 38 84)",
  DC: "rgb(178 142 28)",
  HC: "rgb(44 104 196)",
  HK: "rgb(44 142 88)",
  CONTS: "rgb(132 84 196)",
  LUME: "rgb(20 142 152)"
};
var sampleCalBoard = (me = "Rachel") => {
  const board2 = sampleBoard(me);
  return { ...board2, subs: rowsOf(board2.subs).map((s) => ({ ...s, dot: COLOUR[String(s.code)] ?? s.dot })) };
};
var sampleCalendar = () => ({
  minutes: MINUTES2.flatMap((m) => {
    const dates = m.parts.filter((p) => p.t === "date" && /^\d{4}-\d\d-\d\d$/.test(String(p.v ?? ""))).map((p) => ({ name: p.name, day: p.v }));
    return dates.length ? [{ id: m.id, dates, people: m.people.map(sampleStaff) }] : [];
  }),
  keyDates: [],
  holidays: Object.entries(FEASTS).map(([day5, name]) => ({ day: day5, name }))
});

// src/test/mkt-sample-claims.ts
import { readFileSync as readFileSync9 } from "node:fs";
import { join as join9 } from "node:path";

// src/lib/payment-requests/model.ts
var PR_LIMITS = { items: 30, shares: 10, files: 10, fileBytes: 25 * 1024 * 1024, words: 200 };
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
var str3 = (v) => typeof v === "string" && v !== "" ? v : null;
var n = (v) => {
  const x = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
};
var list2 = (v) => Array.isArray(v) ? v.map(obj) : [];
var names = (v) => Array.isArray(v) ? v.flatMap((x) => str3(x) ? [str3(x)] : []) : null;
var STATUSES = ["draft", "pending_approval", "with_finance", "rejected", "in_pv", "paid", "cancelled"];
var coOf2 = (v) => {
  const c = obj(v);
  return str3(c.code) ? { code: str3(c.code), name: str3(c.name) ?? str3(c.code), dot: str3(c.dot) ?? "" } : null;
};
function attachedOf(v) {
  const a = obj(v);
  if (!str3(a.id) || a.kind !== "task" && a.kind !== "campaign") return null;
  const up = obj(a.campaign);
  return {
    kind: a.kind,
    id: str3(a.id),
    code: str3(a.code) ?? "",
    name: str3(a.name) ?? "",
    co: coOf2(a.co),
    gone: a.gone === true,
    status: str3(a.status) ?? "",
    step: str3(a.step) ?? "",
    due: str3(a.due) ?? "",
    from: str3(a.from) ?? "",
    until: str3(a.until) ?? "",
    campaign: str3(up.id) ? { id: str3(up.id), code: str3(up.code) ?? "", name: str3(up.name) ?? "", co: coOf2(up.co) } : null
  };
}
function parseRequest(raw) {
  const r = obj(raw);
  const id2 = str3(r.id);
  const status = STATUSES.find((s) => s === r.status);
  if (!id2 || !status) return null;
  return {
    id: id2,
    requestNo: str3(r.requestNo),
    status,
    kind: r.kind === "direct_pay" ? "direct_pay" : "claim",
    mine: r.mine === true,
    requesterName: str3(r.requesterName) ?? "Somebody",
    departmentId: str3(r.departmentId) ?? "",
    departmentName: str3(r.departmentName) ?? "\u2014",
    pool: str3(r.pool),
    billingMode: str3(r.billingMode),
    payToSalary: r.payToSalary !== false,
    payeeName: str3(r.payeeName),
    payeeStaffId: str3(r.payeeStaffId),
    payeeBank: str3(r.payeeBank),
    payeeAccount: str3(r.payeeAccount),
    description: str3(r.description) ?? "",
    total: n(r.total),
    byHeadcount: r.byHeadcount === true,
    hcSource: str3(r.hcSource),
    submittedAt: str3(r.submittedAt),
    createdAt: str3(r.createdAt) ?? "",
    updatedAt: str3(r.updatedAt) ?? "",
    rejectedStage: r.rejectedStage === "approval" || r.rejectedStage === "finance" ? r.rejectedStage : null,
    rejectedAt: str3(r.rejectedAt),
    rejectReason: str3(r.rejectReason),
    rejectedByName: str3(r.rejectedByName),
    needsApproval: r.needsApproval === true,
    approvedAt: str3(r.approvedAt),
    approvedByName: str3(r.approvedByName),
    reviewers: names(r.reviewers),
    pvId: str3(r.pvId),
    pvNo: str3(r.pvNo),
    pvStatus: str3(r.pvStatus),
    items: list2(r.items).map((i) => ({ id: str3(i.id) ?? "", description: str3(i.description) ?? "", amount: n(i.amount) })),
    shares: list2(r.shares).map((s) => ({
      id: str3(s.id) ?? "",
      party: s.party === "company" ? "company" : "department",
      departmentId: str3(s.departmentId),
      departmentName: str3(s.departmentName),
      companyId: str3(s.companyId),
      companyName: str3(s.companyName),
      amount: n(s.amount),
      percent: s.percent == null || s.percent === "" ? null : n(s.percent),
      heads: s.heads == null || s.heads === "" ? null : n(s.heads),
      pool: str3(s.pool),
      venture: s.venture === true,
      billBack: typeof s.billBack === "boolean" ? s.billBack : null,
      invoiceId: str3(s.invoiceId),
      invoiceNo: str3(s.invoiceNo),
      invoiceStatus: str3(s.invoiceStatus)
    })),
    files: list2(r.files).map((f) => ({
      id: str3(f.id) ?? "",
      kind: f.kind === "supplier_invoice" ? "supplier_invoice" : "receipt",
      name: str3(f.name) ?? "file",
      contentType: str3(f.contentType),
      size: typeof f.size === "number" ? f.size : f.size == null ? null : n(f.size),
      path: str3(f.path)
    })),
    attached: attachedOf(r.attached),
    unattached: r.unattached === true,
    requesterStaffId: str3(r.requesterStaffId),
    paidOn: str3(r.paidOn),
    accountMoved: r.accountMoved === true
  };
}
function parseRequests(raw) {
  return (Array.isArray(raw) ? raw : []).map(parseRequest).filter((r) => r !== null);
}
function parseContext(raw) {
  const c = obj(raw);
  const departmentId = str3(c.departmentId);
  if (!departmentId) return null;
  const acct = obj(c.salaryAccount);
  const named = (v) => list2(v).map((x) => ({ id: str3(x.id) ?? "", name: str3(x.name) ?? "" })).filter((x) => x.id && x.name);
  return {
    name: str3(c.name) ?? "",
    staffId: str3(c.staffId) ?? "",
    people: list2(c.people).map((p) => ({ id: str3(p.id) ?? "", name: str3(p.name) ?? "", department: str3(p.department) ?? "", hasSalary: p.hasSalary === true })).filter((p) => p.id && p.name),
    departmentId,
    departmentName: str3(c.departmentName) ?? "",
    pool: str3(c.pool),
    salaryAccount: str3(acct.bank) && str3(acct.last4) ? { bank: str3(acct.bank), last4: str3(acct.last4) } : null,
    departments: list2(c.departments).map((x) => ({ id: str3(x.id) ?? "", name: str3(x.name) ?? "", venture: x.venture === true })).filter((x) => x.id && x.name),
    companies: named(c.companies),
    reviewers: names(c.reviewers)?.length ? names(c.reviewers) : null
  };
}
var requestDay = (r) => {
  const at9 = r.submittedAt ?? r.createdAt;
  return at9 ? officeDay(at9).format("YYYY-MM-DD") : "";
};
function parseApproval(raw) {
  const a = obj(raw);
  const departmentName = str3(a.departmentName);
  if (!departmentName) return null;
  return {
    departmentName,
    canApprove: a.canApprove === true,
    approvers: list2(a.approvers).map((x) => ({ id: str3(x.id) ?? "", name: str3(x.name) ?? "" })).filter((x) => x.id && x.name),
    requests: parseRequests(a.requests)
  };
}

// src/lib/marketing/claims.ts
function standOf2(r) {
  if (r.status === "pending_approval") return "ask";
  if (r.status === "rejected") return "back";
  if (r.status === "with_finance" || r.status === "in_pv") return "fin";
  return r.status === "paid" ? "paid" : null;
}
var daySpan = (from, until) => !from ? "" : !until || until === from ? shortDay(from) : from.slice(0, 7) === until.slice(0, 7) ? `${+from.slice(8)}\u2013${shortDay(until)}` : `${shortDay(from)} \u2013 ${shortDay(until)}`;
var sentIn = (r) => requestDay(r).slice(0, 7);
function stepMonth(m, n2) {
  const i = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n2;
  return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}`;
}
function firstMonth(rows, now2, cut) {
  const first2 = rows.reduce((m, r) => {
    const s = standOf2(r) ? sentIn(r) : "";
    return s && s < m ? s : m;
  }, now2);
  return cut && first2 < now2 ? stepMonth(first2, 1) : first2;
}
function attachOptions(board2, camps, now2) {
  const { today } = board2;
  const over2 = (c) => c.until < today;
  return {
    task: taskPicks(board2, now2).sort((a, b) => Number(a.done) - Number(b.done) || (a.done ? b.due.localeCompare(a.due) : (a.due || "9999").localeCompare(b.due || "9999")) || a.code.localeCompare(b.code)).map((t) => ({
      id: t.id,
      name: t.name,
      co: t.co,
      note: t.done ? "Done" : t.due ? shortDay(t.due) : "",
      find: t.find,
      sub: ["Task", ...t.done ? ["Done"] : [t.line.stage, t.due && shortDay(t.due)]].filter(Boolean).join(" \xB7 ")
    })),
    campaign: [...camps].sort((a, b) => Number(over2(a)) - Number(over2(b)) || (over2(a) ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from))).map((c) => ({ id: c.id, name: c.name, co: c.co, note: daySpan(c.from, c.until), find: `${c.co.name} ${campFinds(c)}`, sub: `Campaign \xB7 ${daySpan(c.from, c.until)}` }))
  };
}

// src/test/mkt-sample-claims.ts
var FILE = JSON.parse(readFileSync9(join9(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/claims.json"), "utf8"));
var BOSSES = ["Rachel", "Mei"];
var DOTS = { "2990": "rgb(238 108 53)", CAR: "rgb(206 38 84)", DC: "rgb(178 142 28)", HC: "rgb(44 104 196)", HK: "rgb(44 142 88)", CONTS: "rgb(132 84 196)", LUME: "rgb(20 142 152)" };
var claimId = (no) => `00000000-0000-4000-8000-${no.replace(/\D/g, "").padStart(12, "0")}`;
var at5 = (t) => `${t.replace(" ", "T")}${t.length > 10 ? ":00" : "T10:00:00"}+08:00`;
var upper = (name) => name.toUpperCase();
var board = sampleBoard();
var [projects, stages, subs2, deals] = [rowsOf(board.projects), rowsOf(board.stages), rowsOf(board.subs), rowsOf(sampleCampaigns().rows)];
var coOf3 = (id2) => {
  const x = subs2.find((y) => y.id === id2);
  return x ? { code: x.code, name: x.name, dot: DOTS[x.code] ?? "" } : null;
};
var dealOf = (d) => ({ id: d.id, code: d.code, name: d.name, co: coOf3(d.sub) });
function attached(link) {
  if (!link) return null;
  if (link[0] === "camp") {
    const d = deals.find((x) => x.id === link[1]);
    return { kind: "campaign", ...dealOf(d), gone: false, from: d.from, until: d.until };
  }
  const p = projects.find((x) => x.id === link[1]);
  const now2 = stages.find((x) => x.project === p.id && x.status !== "done");
  const up = deals.find((d) => d.tasks.includes(p.id));
  return { kind: "task", id: p.id, code: p.trackId, name: p.title, co: coOf3(p.sub), gone: false, status: p.status, step: now2?.name ?? null, due: now2?.dueOn ?? p.dueOn, campaign: up ? dealOf(up) : null };
}
function claimRow(c, me) {
  const boss = BOSSES.includes(c.by);
  const own = c.by === me;
  const team = FILE.team.find((x) => x[0] === c.by);
  const no = c.to ? c.to[2].replace(/\D/g, "") : "";
  return {
    id: claimId(c.id),
    requestNo: c.id,
    kind: c.kind === "c" ? "claim" : "direct_pay",
    mine: own,
    status: c.back ? "rejected" : c.paid ? "paid" : c.ok || boss ? "with_finance" : "pending_approval",
    requesterName: upper(c.by),
    requesterStaffId: sampleStaff(c.by),
    departmentId: "dept-mkt",
    departmentName: "Marketing",
    pool: "dept_pool_marketing",
    billingMode: null,
    payToSalary: c.kind === "c",
    payeeName: c.to ? c.to[0] : upper(c.by),
    payeeStaffId: c.to ? null : sampleStaff(c.by),
    payeeBank: c.to ? c.to[1] : team?.[2] ?? null,
    payeeAccount: c.to ? own ? no : `\u2022\u2022\u2022\u2022 ${no.slice(-4)}` : `\u2022\u2022\u2022\u2022 ${team?.[3]}`,
    description: c.what,
    total: c.rm,
    byHeadcount: false,
    hcSource: null,
    submittedAt: at5(c.sent),
    createdAt: at5(c.sent),
    updatedAt: at5(c.paid || c.ok || c.back?.[0] || c.sent),
    needsApproval: !boss,
    approvedAt: c.ok ? at5(c.ok) : null,
    approvedByName: c.ok ? "RACHEL" : null,
    reviewers: c.ok || c.paid || c.back || boss ? null : ["RACHEL"],
    rejectedStage: c.back ? "approval" : null,
    rejectedAt: c.back ? at5(c.back[0]) : null,
    rejectReason: c.back?.[2] ?? null,
    rejectedByName: c.back ? upper(c.back[1]) : null,
    pvId: c.paid ? `pv-${c.id}` : null,
    pvNo: c.paid ? `PV-${c.id.slice(4)}` : null,
    pvStatus: c.paid ? "paid" : null,
    paidOn: c.paid || null,
    accountMoved: false,
    unattached: !c.link,
    attached: attached(c.link),
    items: [{ id: `${c.id}-1`, description: c.what, amount: c.rm }],
    shares: [],
    files: c.files.map((f, i) => ({ id: `${c.id}-f${i}`, kind: c.kind === "c" ? "receipt" : "supplier_invoice", name: `${f.n}.pdf`, contentType: "application/pdf", size: 48e3, path: `sample/${c.id}/${f.n}.pdf` }))
  };
}
var sampleClaims = FILE.claims;
var sampleMine = (me = "Rachel") => FILE.claims.filter((c) => c.by === me).map((c) => claimRow(c, me));
var sampleApproval = (me = "Rachel") => ({
  departmentName: "Marketing",
  canApprove: true,
  approvers: BOSSES.map((n2) => ({ id: sampleStaff(n2), name: upper(n2) })),
  requests: FILE.claims.map((c) => claimRow(c, me))
});
function sampleContext(me = "Rachel") {
  const team = FILE.team.find((x) => x[0] === me);
  const person = (name) => ({ id: sampleStaff(name), name: upper(name), department: "Marketing", hasSalary: true });
  return {
    name: upper(me),
    staffId: sampleStaff(me),
    departmentId: "dept-mkt",
    departmentName: "Marketing",
    pool: "dept_pool_marketing",
    salaryAccount: team ? { bank: team[2], last4: team[3] } : null,
    reviewers: BOSSES.includes(me) ? null : ["RACHEL"],
    departments: [
      { id: "dept-hr", name: "Human Resources", venture: false },
      { id: "dept-id", name: "Interior Design", venture: false },
      { id: "dept-rev", name: "Revenue", venture: false },
      { id: "dept-vo", name: "Venture Office", venture: true }
    ],
    companies: subs2.filter((x) => !x.client).map((x) => ({ id: x.id, name: x.name })),
    people: FILE.team.map((x) => person(x[0]))
  };
}
function sampleClaimPage(me = "Rachel") {
  const boss = BOSSES.includes(me);
  const team = boardFromRow(sampleBoard(me));
  const own = parseRequests(sampleMine(me));
  const had = new Set(own.map((r) => r.id));
  const rows = [...own, ...boss ? parseApproval(sampleApproval(me)).requests.filter((r) => !had.has(r.id)) : []];
  return {
    rows,
    names: Object.fromEntries(team.team.map((p) => [p.id, calledBy(p)])),
    who: `login-${me}`,
    me: upper(me),
    now: "2026-12",
    first: firstMonth(rows, "2026-12", false),
    decides: boss,
    whole: boss,
    write: { ctx: parseContext(sampleContext(me)) },
    picks: attachOptions(team, campaignsFromRow(sampleCampaigns(me)).rows, SAMPLE_NOW),
    none: null
  };
}

// src/lib/marketing/billing.ts
var import_dayjs3 = __toESM(require_dayjs_min());

// src/lib/marketing/blocks.ts
var BLOCK_KINDS = [
  "text",
  "h1",
  "h2",
  "bullet",
  "number",
  "toggle",
  "toggle1",
  "toggle2",
  "callout",
  "divider",
  "table",
  "link",
  "sync"
];
var blockOf = (v) => BLOCK_KINDS.find((k) => k === v) ?? null;

// src/lib/marketing/tasks.ts
var FIELD_TYPES = ["Text", "Number", "Select", "Multi-select", "Date", "Person", "File", "Checkbox", "Table", "Note"];
var COL_TYPES = ["Text", "Number", "Checkbox", "Date", "Person"];
var TASK_TYPES = [
  { key: "ads", label: "Ads" },
  { key: "social", label: "Social Media" },
  { key: "content", label: "Content (Video)" },
  { key: "brand", label: "Brand" },
  { key: "other", label: "Other" }
];
var ASKS = { Text: ["text", "link", "place"], File: ["file", "photo", "video"] };
var askOf = (type, v) => ASKS[type]?.find((a) => a === v);
var CAL_KINDS = [
  { key: "post", label: "Post day", glyph: "\u{1F4E3}", tone: "social" },
  { key: "shoot", label: "Shoot day", glyph: "\u{1F3AC}", tone: "content" },
  { key: "meeting", label: "Meeting", glyph: "\u{1F5D3}\uFE0F", tone: "manager" },
  { key: "ads_live", label: "Ads go-live", glyph: "\u{1F4C8}", tone: "ads" },
  { key: "ads_end", label: "Ads end", glyph: "\u{1F6D1}", tone: "ads" },
  { key: "report", label: "Report day", glyph: "\u{1F4CA}", tone: "brand" }
];
function calOf(v) {
  if (!isObj5(v)) return null;
  const kind = CAL_KINDS.find((c) => c.key === v.kind)?.key;
  return kind ? { kind, pic: v.pic === true } : null;
}
var isObj5 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function tableRows(v) {
  let x = v;
  if (typeof x === "string" && x.trim().startsWith("[")) {
    try {
      x = JSON.parse(x);
    } catch {
      x = [];
    }
  }
  if (isObj5(x)) x = x.rows;
  return Array.isArray(x) ? x.filter(Array.isArray).map((r) => r.map((c) => typeof c === "string" ? c : c === true ? "true" : "")) : [];
}
var EMPTY_WORK = { notes: "", links: [], vals: {}, files: [] };
function formFromRow(v) {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj5).flatMap((f) => {
    const type = FIELD_TYPES.find((t) => t === f.type);
    const label = typeof f.label === "string" ? f.label : "";
    if (!type || !label) return [];
    const cols = Array.isArray(f.cols) ? f.cols.filter(isObj5).map((c) => ({
      name: String(c.name ?? ""),
      type: COL_TYPES.find((t) => t === c.type) ?? "Text",
      ...typeof c.id === "string" && c.id ? { id: c.id } : {},
      ...typeof c.stage === "string" ? { stage: c.stage } : c.stage === null ? { stage: null } : {},
      ...typeof c.req === "boolean" ? { req: c.req } : {},
      ...typeof c.pic === "boolean" ? { pic: c.pic } : {}
    })) : void 0;
    const rows = Array.isArray(f.rows) ? f.rows.filter(Array.isArray).map((r) => (cols ?? []).map((_, i) => typeof r[i] === "string" ? r[i] : "")) : [];
    const extras = {};
    if (typeof f.id === "string" && f.id) extras.id = f.id;
    if (typeof f.req === "boolean") extras.req = f.req;
    if (typeof f.pic === "boolean") extras.pic = f.pic;
    const ask = askOf(type, f.ask);
    if (ask) extras.ask = ask;
    if (type === "Date") {
      const cal = calOf(f.cal);
      if (cal) extras.cal = cal;
    }
    if ((type === "Select" || type === "Multi-select") && Array.isArray(f.opts)) extras.opts = f.opts.filter((o) => typeof o === "string");
    if ((type === "Select" || type === "Multi-select") && typeof f.list === "string" && f.list) extras.list = f.list;
    if (typeof f.section === "string" && f.section) extras.section = f.section;
    if (typeof f.sectionTitle === "string" && f.sectionTitle) extras.sectionTitle = f.sectionTitle;
    const block = type === "Note" && isObj5(f.block) ? blockOf(f.block.kind) : null;
    if (block && isObj5(f.block)) extras.block = { kind: block, text: typeof f.block.text === "string" ? f.block.text : "", body: typeof f.block.body === "string" ? f.block.body : "" };
    return [{ label, type, ...type === "Table" ? { cols: cols ?? [], ...rows.length ? { rows } : {} } : {}, ...extras }];
  });
}
function workFromRow(v) {
  if (!isObj5(v)) return EMPTY_WORK;
  const links = Array.isArray(v.links) ? v.links.filter(isObj5).filter((l) => typeof l.url === "string").map((l) => ({ url: String(l.url), label: typeof l.label === "string" ? l.label : "" })) : [];
  const vals = {};
  if (isObj5(v.vals)) for (const [k, x] of Object.entries(v.vals)) {
    if (typeof x === "string" || typeof x === "boolean") vals[k] = x;
    else if (Array.isArray(x)) vals[k] = x.filter((o) => typeof o === "string");
    else if (isObj5(x) && Array.isArray(x.rows)) vals[k] = JSON.stringify(tableRows(x));
  }
  const files = Array.isArray(v.files) ? v.files.filter(isObj5).filter((f) => typeof f.path === "string" && f.path).map((f) => ({
    path: String(f.path),
    ...typeof f.lib === "string" && f.lib ? { lib: f.lib } : {},
    name: typeof f.name === "string" && f.name ? f.name : String(f.path).split("/").pop() || "File",
    size: Math.max(0, Number(f.size) || 0),
    mime: typeof f.mime === "string" ? f.mime : "",
    field: typeof f.field === "string" && f.field ? f.field : null,
    by: typeof f.by === "string" ? f.by : "",
    at: typeof f.at === "string" && f.at ? f.at : null
  })) : [];
  return { notes: typeof v.notes === "string" ? v.notes : "", links, vals, files };
}

// src/lib/marketing/minutes.ts
var MINUTES_TYPES = ["Short text", "Long text", "Date", "Number", "People", "Project link", "Free space", "Table", "Signature", "Campaign period", "Title", "File"];
var MINUTES_COL_TYPES = ["Text", "Number", "Date", "Person"];
var MINUTES_ASKS = ["points", "decide", "action", "place", "photo", "file"];
var isObj6 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str4 = (v) => typeof v === "string" ? v : "";
var seq = 0;
var fieldKey = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`.slice(0, 24);
var KEY_RE = /^[A-Za-z0-9_-]{1,24}$/;
var colTypeOf = (type, name) => MINUTES_COL_TYPES.find((t) => t === type) ?? (/date|due|deadline|day/i.test(name) ? "Date" : "Text");
function startRows(f) {
  const cols = f.cols ?? [];
  return (f.rows ?? [[], []]).map((r) => cols.map((_, k) => r[k] ?? ""));
}
function minutesFieldFromRow(v) {
  if (!isObj6(v)) return null;
  const type = MINUTES_TYPES.find((t) => t === v.type);
  if (!type) return null;
  const key = typeof v.id === "string" && KEY_RE.test(v.id) ? v.id : fieldKey();
  const help = str4(v.help).trim();
  const ask = MINUTES_ASKS.find((a) => a === v.ask);
  const f = {
    key,
    name: str4(v.name),
    type,
    req: v.req === true,
    pic: v.pic === true,
    lock: v.lock === true,
    ...help ? { help } : {},
    ...ask ? { ask } : {},
    ...str4(v.pre) ? { pre: str4(v.pre) } : {}
  };
  if (type === "Table") {
    f.cols = Array.isArray(v.cols) ? v.cols.filter(isObj6).map((c) => ({ name: str4(c.name), type: colTypeOf(str4(c.type), str4(c.name)) })) : [];
    if (Array.isArray(v.rows)) f.rows = startRows({ cols: f.cols, rows: v.rows.filter(Array.isArray).map((r) => r.map(str4)) });
    f.staffRows = v.staffRows !== false;
    f.staffCols = v.staffCols === true;
  }
  return f;
}
function rulesFromRow(v) {
  const r = isObj6(v) ? v : {};
  return { sign: r.sign === true, pic: r.pic === true, picAll: r.pic === true && r.picAll === true, project: r.project === true, file: r.file === true, lock: r.lock === true };
}

// src/lib/marketing/minutes-doc.ts
var col = (name, type) => ({ name, type });
var OWN_COLS = {
  points: [col("Topic", "Text"), col("Notes", "Text")],
  decide: [col("Decision", "Text")],
  action: [col("What", "Text"), col("Who", "Person"), col("Due", "Date")]
};
var TABLE_COLS = [col("Item", "Text"), col("Note", "Text")];
var isObj7 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str5 = (v) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
var objs = (v) => Array.isArray(v) ? v.filter(isObj7) : [];
var filesFromRow = (v) => objs(v).filter((f) => str5(f.path)).map((f) => ({ path: str5(f.path), name: str5(f.name) || "File", size: Number(f.size) || 0, mime: str5(f.mime), ...str5(f.look) ? { look: str5(f.look) } : {} }));

// src/lib/marketing/project.ts
var isObj8 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str6 = (v) => typeof v === "string" ? v : "";
var strOrNull2 = (v) => typeof v === "string" && v ? v : null;
var strRows = (v) => Array.isArray(v) ? v.filter(Array.isArray).map((r) => r.map((c) => typeof c === "string" ? c : "")) : [];
function valueFromRow(v) {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && v.some(isObj8)) return { files: filesFromRow(v) };
  if (Array.isArray(v)) return v.filter((x) => typeof x === "string");
  if (isObj8(v) && ("from" in v || "to" in v) && !("rows" in v)) return { from: str6(v.from), to: str6(v.to) };
  if (isObj8(v)) {
    const words = (x) => x.map((c) => typeof c === "string" ? c : "");
    return { rows: strRows(v.rows), ...Array.isArray(v.cols) ? { cols: words(v.cols) } : {}, ...Array.isArray(v.xcols) && v.xcols.length ? { xcols: words(v.xcols) } : {} };
  }
  return null;
}
function minutesFromRow(m) {
  const t = isObj8(m.template) ? m.template : {};
  const vals = {};
  if (isObj8(m.vals)) for (const [k, x] of Object.entries(m.vals)) {
    const v = valueFromRow(x);
    if (v !== null) vals[k] = v;
  }
  const signed = {};
  if (isObj8(m.signed)) for (const [k, x] of Object.entries(m.signed)) signed[k] = isObj8(x) ? str6(x.at) : "";
  return {
    id: str6(m.id),
    title: str6(m.title),
    intake: m.intake === true,
    status: m.status === "sent" || m.status === "completed" ? m.status : "draft",
    locked: m.locked === true,
    rev: typeof m.rev === "number" ? m.rev : 1,
    vals,
    signed,
    notes: str6(m.notes),
    completedAt: strOrNull2(m.completedAt),
    completedBy: strOrNull2(m.completedBy),
    updatedBy: strOrNull2(m.updatedBy),
    template: {
      id: str6(t.id),
      version: typeof t.version === "number" ? t.version : 1,
      name: str6(t.name),
      fields: (Array.isArray(t.fields) ? t.fields : []).map(minutesFieldFromRow).filter((f) => !!f),
      rules: rulesFromRow(t.rules)
    }
  };
}

// src/lib/marketing/task.ts
var TASK_COL_TYPES = ["Text", "Number", "Checkbox", "Date", "Person"];
function extraColsFromRow(v) {
  if (!isObj9(v)) return {};
  return Object.fromEntries(Object.entries(v).map(([k, list3]) => [k, (Array.isArray(list3) ? list3 : []).filter(isObj9).flatMap((c) => {
    const type = TASK_COL_TYPES.find((t) => t === c.type) ?? "Text";
    return str7(c.id) ? [{ id: str7(c.id), name: str7(c.name), type, by: strOrNull3(c.by), stage: typeof c.stage === "number" ? c.stage : null }] : [];
  })]).filter(([, list3]) => list3.length > 0));
}
function planAppr(a) {
  if (a.kind === "pic") return [a.all === true ? { kind: "pic", all: true } : { kind: "pic" }];
  if (a.kind === "assign") return [{ kind: "assign" }];
  if (a.kind === "person" && typeof a.staff === "string") return [{ kind: "person", staff: a.staff }];
  if (Array.isArray(a.ids)) {
    const id2 = a.ids.find((x) => typeof x === "string" && x.length > 0);
    if (!id2) return [];
    if (id2 === "next") return typeof a.nextWho === "string" && a.nextWho ? [{ kind: "person", staff: a.nextWho }] : [];
    return id2 === PIC_ID ? [a.picAll === true ? { kind: "pic", all: true } : { kind: "pic" }] : id2 === "assign" ? [{ kind: "assign" }] : [{ kind: "person", staff: id2 }];
  }
  return [];
}
function picLinkFromRow(v) {
  if (!isObj9(v) || !str7(v.link)) return null;
  return { pic: str7(v.pic), whatsapp: str7(v.whatsapp), pic2: str7(v.pic2), whatsapp2: str7(v.whatsapp2), link: str7(v.link), link2: strOrNull3(v.link2) };
}
function picMinutesFromRow(v) {
  if (!isObj9(v)) return null;
  const reply = isObj9(v.reply) ? v.reply : null;
  const override = isObj9(v.override) ? v.override : null;
  return {
    status: projectFromRow({ status: v.status }).status,
    pic: str7(v.pic),
    whatsapp: str7(v.whatsapp),
    pic2: str7(v.pic2),
    whatsapp2: str7(v.whatsapp2),
    link: strOrNull3(v.link),
    link2: strOrNull3(v.link2),
    sentAt: strOrNull3(v.sentAt),
    reply: reply ? {
      decision: reply.decision === "approved" ? "approved" : "changes",
      name: str7(reply.name),
      reason: str7(reply.reason),
      at: strOrNull3(reply.at),
      pic: reply.pic === 2 ? 2 : 1
    } : null,
    override: override ? { by: str7(override.by), at: strOrNull3(override.at), reason: str7(override.reason) } : null,
    ok: picOkFromRow(v.ok),
    edited: strOrNull3(v.edited)
  };
}
var isObj9 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var str7 = (v) => typeof v === "string" ? v : "";
var strOrNull3 = (v) => typeof v === "string" && v ? v : null;
var day3 = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
var FREE = ["text", "heading", "check", "divider"];
function freeFromRow(v) {
  return rowsOf(v).filter((b) => str7(b.id) && FREE.includes(b.type)).map((b) => ({ id: str7(b.id), type: b.type, text: str7(b.text), done: b.done === true, by: str7(b.by) }));
}
function eventFromRow(e) {
  return {
    id: Number(e.id) || 0,
    at: str7(e.at),
    actor: str7(e.actor),
    action: str7(e.action),
    stage: typeof e.stage === "number" ? e.stage : null,
    stageName: strOrNull3(e.stageName),
    fromTo: strOrNull3(e.fromTo),
    reason: strOrNull3(e.reason),
    version: strOrNull3(e.version),
    data: isObj9(e.data) ? e.data : null
  };
}
function taskFromRow(v) {
  if (!isObj9(v) || !isObj9(v.project)) return null;
  const p = v.project;
  const base = projectFromRow(p);
  if (!base.id || !base.trackId) return null;
  const qType = TASK_TYPES.find((t) => t.key === p.qType)?.key ?? null;
  const stages2 = rowsOf(v.stages).map((s) => {
    const spec = isObj9(s.spec) ? s.spec : {};
    return {
      ...stageFromRow(s),
      mode: s.mode === "assign" || s.mode === "prev" ? s.mode : "person",
      cands: Array.isArray(s.cands) ? s.cands.filter((c) => typeof c === "string") : [],
      extra: typeof s.extra === "string" && s.extra ? s.extra : null,
      plan: (Array.isArray(s.appr) ? s.appr : []).filter(isObj9).flatMap(planAppr),
      sid: typeof spec.sid === "string" && spec.sid ? spec.sid : null,
      lateToldAt: strOrNull3(s.lateToldAt),
      picText: strOrNull3(s.picText) ?? (typeof spec.picText === "string" && spec.picText ? spec.picText : null),
      picOk: picOkFromRow(s.picOk),
      form: formFromRow(spec.form),
      back: typeof spec.back === "number" ? spec.back : null,
      work: workFromRow(s.work)
    };
  });
  const series = isObj9(v.series) ? {
    id: str7(v.series.id),
    trackId: str7(v.series.trackId),
    title: str7(v.series.title),
    status: projectFromRow({ status: v.series.status }).status,
    rule: isObj9(v.series.recur) ? ruleFromRow(v.series.recur.rule) : null,
    runs: rowsOf(v.series.runs).map((r) => ({
      id: str7(r.id),
      run: Number(r.run) || 0,
      trackId: str7(r.trackId),
      status: projectFromRow({ status: r.status }).status,
      startsOn: day3(r.startsOn),
      dueOn: day3(r.dueOn),
      cur: Number(r.cur) || 0,
      now: isObj9(r.now) ? stageFromRow(r.now) : null
    }))
  } : null;
  return {
    today: day3(v.today) ?? "",
    me: strOrNull3(v.me),
    team: rowsOf(v.team).filter((x) => str7(x.id)).map(personFromRow),
    sub: isObj9(v.sub) ? subFromRow(v.sub) : null,
    project: {
      ...base,
      brief: strOrNull3(p.brief),
      qType,
      createdBy: strOrNull3(p.createdBy),
      notifyDone: (Array.isArray(p.notifyDone) ? p.notifyDone : []).filter((x) => typeof x === "string"),
      free: freeFromRow(p.free),
      parentProject: parentFromRow(p.parent),
      deliv: delivFromRow(p.deliv),
      locked: p.locked === true,
      pic2: strOrNull3(p.pic2),
      posted: Object.fromEntries(Object.entries(isObj9(p.posted) ? p.posted : {}).flatMap(([k, x]) => {
        const m = postedFromRow(x);
        return m ? [[k, m]] : [];
      })),
      source: sourceFromRow(p.source),
      picMinutes: picMinutesFromRow(p.picMinutes),
      picLink: picLinkFromRow(p.picLink),
      overdue: isObj9(p.overdue) ? overdueFromRow(p.overdue) : null,
      finish: isObj9(p.finish) ? finishFromRow(p.finish, str7(isObj9(p.wf) ? p.wf.category : "") || "task") : null,
      extraCols: extraColsFromRow(p.extraCols),
      wf: isObj9(p.wf) ? { category: str7(p.wf.category), tname: str7(p.wf.tname), version: Number(p.wf.version) || 0 } : null,
      sections: rowsOf(p.sections).map((x) => ({ id: str7(x.id), emoji: str7(x.emoji), title: str7(x.title), stage: typeof x.stage === "string" && x.stage ? x.stage : null }))
    },
    viewer: { staff: strOrNull3(v.me), manages: v.manages === true },
    stages: stages2,
    subtasks: rowsOf(v.subtasks).map((t) => ({ ...subtaskFromRow(t), ask: formFromRow([t.ask])[0] ?? null, work: workFromRow(t.work) })),
    events: rowsOf(v.events).map(eventFromRow),
    series,
    holidays: holidaysFromRow(v.holidays),
    minutes: isObj9(v.minutes) ? minutesFromRow(v.minutes) : null
  };
}
function picOkFromRow(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v;
  const out = {};
  for (const k of ["1", "2"]) {
    const x = r[k];
    if (x && typeof x === "object" && !Array.isArray(x)) {
      const o = x;
      out[k] = { name: typeof o.name === "string" ? o.name : "", at: typeof o.at === "string" ? o.at : null };
    }
  }
  return Object.keys(out).length ? out : null;
}
function parentFromRow(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v;
  const status = typeof r.status === "string" ? r.status : "active";
  return typeof r.id === "string" && r.id ? { id: r.id, trackId: String(r.trackId ?? ""), title: String(r.title ?? ""), status } : null;
}
function delivFromRow(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v;
  const n2 = Number(r.n), of2 = Number(r.of);
  const run = Number(r.run);
  return {
    group: String(r.group ?? ""),
    item: String(r.item ?? ""),
    n: Number.isFinite(n2) ? n2 : 1,
    of: Number.isFinite(of2) ? of2 : 1,
    ...Number.isInteger(run) && run >= 1 ? { run } : {}
  };
}

// src/test/mkt-sample-home.ts
import { readFileSync as readFileSync10 } from "node:fs";
import { join as join10 } from "node:path";
var HOMES = JSON.parse(readFileSync10(join10(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data/homes.json"), "utf8")).homes;
var WHO = { Rachel: ["rabbit", "tiger"], Siti: ["goat"], Ali: ["dog"], Jason: ["monkey"], Aina: ["pig"], Mei: ["snake"], Hafiz: ["horse"], "Wei Lun": ["dragon"] };
var WON = {
  Rachel: { ontime: 14, first: 14, help: 5 },
  Siti: { ontime: 13, first: 13, help: 10 },
  Ali: { ontime: 5, first: 5, help: 3, reel: 2 },
  Jason: { ontime: 11, first: 11, help: 3, idea: 7 },
  Aina: { ontime: 13, first: 13, help: 7 },
  Mei: { ontime: 3, first: 3, reel: 2, idea: 2 },
  Hafiz: { ontime: 4, first: 4, help: 3 },
  "Wei Lun": { ontime: 1, first: 1, idea: 1 }
};
var id = (name) => sampleStaff(name);
var room = (name) => {
  const [wall, floor, has, art] = HOMES[name];
  return { wall, floor, art, has: Object.fromEntries(Object.entries(has).map(([k, v]) => [k, [v[0], v[1], v[2] ?? 0, v[3] ?? 0]])) };
};
var title = (name) => name === "Rachel" ? "MARKETING MANAGER" : "MARKETING EXECUTIVE";
var sampleHomes = (me = "Rachel") => ({
  me: me ? { staff: id(me), first: me, room: room(me), cups: WON[me], likes: 2 } : { staff: null, first: null, room: null, cups: {}, likes: 0 },
  models: [],
  people: Object.keys(HOMES).filter((n2) => WHO[n2] && n2 !== me).sort().map((n2) => ({
    staff: id(n2),
    first: n2,
    title: title(n2),
    buddy: { on: true, who: WHO[n2], names: {} },
    room: room(n2),
    models: [],
    cups: WON[n2],
    likes: 1,
    liked: false
  }))
});
var at6 = (time) => `${SAMPLE_TODAY}T${time}:00+08:00`;
var SAID = [
  { t: "14:32", who: "Jason", text: "Who left the slide in the middle of the park" },
  { t: "14:33", who: "Wei Lun", text: "Not me. Minty is still on it" },
  { t: "15:10", who: "Siti", text: "fed Rachel's rabbit an ice cream", data: { fed: id("Rachel"), pet: "rabbit", food: "icecream" } },
  { t: "15:42", who: "Siti", text: "Year end reel is approved!! Snacks for everyone" },
  { t: "16:20", who: "Mei", text: "My new sofa is in, come and sit" },
  { t: "16:51", who: "Ali", text: "Pudding is waiting at the park, anyone?" }
];
var message = (m, i) => ({ id: i + 1, from: id(m.who), first: m.who, body: m.text ?? null, project: null, data: m.data ?? null, at: at6(m.t) });
var sampleTalk2 = () => ({ with: "lobby", messages: SAID.map(message), more: false });
var sampleChats = (me = "Rachel") => ({
  me: me ? id(me) : null,
  reviewer: false,
  lobby: { last: message(SAID[SAID.length - 1], SAID.length - 1), unread: false },
  dms: me ? Object.keys(WHO).filter((n2) => n2 !== me).sort().map((n2) => ({ staff: id(n2), first: n2, title: title(n2), avatarPath: null, last: null, unread: false })) : []
});
var sampleBuddy = (now2 = /* @__PURE__ */ new Date()) => ({
  first: "Rachel",
  set: { on: true, who: WHO.Rachel, talk: "all", care: "hour", skip: [], names: {}, lang: "zh" },
  fed: [],
  tasks: [["Script", 3], ["Edit", 2], ["Design", 1]].map(([name, h], i) => ({
    p: `p${i}`,
    i: 1,
    title: "Year end",
    stage: name,
    days: 2,
    due: null,
    doneAt: new Date(now2.getTime() - Number(h) * 36e5).toISOString(),
    mine: true
  }))
});

// src/test/mkt-sample-products.ts
import { readFileSync as readFileSync11 } from "node:fs";
import { join as join11 } from "node:path";
var root3 = join11(process.cwd(), "docs/design_handoff_marketing_view_v2");
var page = readFileSync11(join11(root3, "design/Product.dc.html"), "utf8").replace(/\r\n/g, "\n");
var lines = (from, to) => page.slice(page.indexOf(from), page.indexOf(to)).split("\n").flatMap((l) => /^\s*\["[0-9a-f]{8}"/.test(l) ? [JSON.parse(l.trim().replace(/,$/, ""))] : []);
var LINES = { 2990: lines("shops = {", "carres: { name:"), carres: lines("carres: { name:", "// \u2500\u2500 The series:") };
var KINDS2 = { Sofa: "SOFA", Mattress: "MATTRESS", Bedframe: "BEDFRAME", Dining: "DINING", Accessory: "ACCESSORY", "Sofa accessory": "FABRIC_ACCESSORY" };
var said2 = (from, key) => {
  const at9 = page.indexOf(from);
  const [, words] = new RegExp(`${key}: '((?:[^'\\\\]|\\\\.)*)'`).exec(page.slice(at9)) ?? [];
  return JSON.parse(`"${(words ?? "").replace(/\\'/g, "'").replace(/"/g, '\\"')}"`);
};
var productKey = (id2) => `${id2}-0000-4000-8000-000000000000`;
var SERIES_IDS = { signature: "aaaaaaaa-0000-4000-8000-000000000001", beyond: "aaaaaaaa-0000-4000-8000-000000000002", atelier: "aaaaaaaa-0000-4000-8000-000000000003" };
var ALL = Object.values(SERIES_IDS);
var sampleSeries = () => [1, 2, 3].map((no, i) => ({
  id: ALL[i],
  no,
  name: said2(`		${no}: { name: '2990\u2019s`, "name"),
  text: said2(`		${no}: { name: '2990\u2019s`, "text"),
  tone: said2(`		${no}: { name: '2990\u2019s`, "tone"),
  feat: said2(`		${no}: { name: '2990\u2019s`, "feat"),
  price: [2990, 3990, 4990][i],
  own: false,
  from: no === 3,
  shade: 0,
  rev: 1,
  by: null,
  at: "2026-12-24T09:00:00+08:00"
}));
var QUESTIONS = JSON.parse(readFileSync11(join11(root3, "sample-data/product-questions.json"), "utf8"));
var sampleNames = (kinds = Object.keys(KINDS2)) => Object.fromEntries(kinds.map((k) => [KINDS2[k], (QUESTIONS.starts[k] ?? []).map(([name, items2]) => ({ name, items: items2 }))]));
function options(facts) {
  const of2 = (name) => facts.find((x) => x[0] === name)?.[1] ?? "";
  const list3 = (v) => v ? v.split(", ").map((x) => x.replace("\u2033", '"')) : null;
  const range = (v) => {
    const [a, b] = v.split(" to ").map(parseFloat);
    return b ? [`${a}"`, `${a + 2}"`, `${b}"`] : list3(v);
  };
  const count = (v) => parseInt(v, 10) || null;
  const size = { Single: "S", "Super single": "SS", Queen: "Q", King: "K", "Super king": "SK" };
  return {
    sizes: list3(of2("Seat size") || of2("Size"))?.map((x) => size[x] ?? x) ?? null,
    modules: count(of2("Modules")),
    divan: range(of2("Divan height")),
    total: range(of2("Total height")),
    thick: count(of2("Thickness")),
    legs: list3(of2("Leg height")),
    fabrics: count(of2("Fabric"))
  };
}
var picture = (name, from = "https://pictures.test/") => `${from}${name.replace("./", "")}`;
var TOLD = "2392";
var items = () => [["about", "About", "p1"], ["featured", "Featured", null]].map(([id2, name, m]) => {
  const at9 = `{ id: '${id2}', name: '${name}'`;
  return { id: id2, name, h: "", t: said2(at9, "t"), f: said2(at9, "f"), two: false, b1: "", b2: "", m, p1: null };
});
var shots = (l, from) => l[5] ? [{ id: "p1", pos: "main", url: picture(l[5], from), mime: "image/webp" }] : [];
var lineOf = (brand, l) => {
  const told = brand === "2990" && l[1] === TOLD;
  return {
    key: productKey(l[0]),
    name: l[1],
    kind: KINDS2[l[3]] ?? "OTHER",
    code: l[2] || null,
    on: l[4] === 1,
    typed: brand === "carres",
    skus: brand === "carres" ? 0 : l[6],
    series: told ? SERIES_IDS.beyond : null,
    price: null,
    asks: told ? { series: SERIES_IDS.beyond, price: 3990 } : null,
    rev: brand === "carres" ? 1 : 0,
    told,
    live: told
  };
};
var sampleShop = (brand, from) => ({
  co: { id: brand === "2990" ? "co-2990" : "co-carres", code: brand === "2990" ? "2990" : "CAR", name: brand === "2990" ? "2990 Home" : "Carres" },
  feed: brand === "2990",
  series: brand === "2990" ? sampleSeries() : [],
  names: sampleNames(),
  rows: LINES[brand].map((l) => ({ ...lineOf(brand, l), face: l[5] ? { url: picture(l[5], from) } : null }))
});
function sampleProduct(brand, name, change = {}, from) {
  const l = LINES[brand].find((x) => x[1] === name);
  if (!l) throw new Error(`The handoff has no product called ${name}`);
  const line = lineOf(brand, l);
  const told = line.told === true;
  return {
    ...line,
    options: brand === "carres" ? options([]) : options(l[7]),
    items: told ? items() : [],
    secs: null,
    rows: null,
    off: [],
    photos: shots(l, from),
    hero: l[5] ? "p1" : null,
    homes: [],
    homesOn: true,
    telling: brand === "carres" ? `telling-${name}` : "",
    kept: [],
    by: null,
    at: null,
    pos: told ? { seen: "seen-1", at: "2026-12-22T16:20:00+08:00", same: false } : null,
    ...change
  };
}

// src/test/mkt-sample-performance.ts
var NOW = Date.parse("2026-12-20T07:00:00Z");
var TODAY = "2026-12-20";
function dice(seed) {
  let a = seed;
  const next = () => {
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return { next, int: (from, to) => from + Math.floor(next() * (to - from + 1)), of: (l) => l[Math.floor(next() * l.length)] };
}
var daysTo = (n2, today = TODAY) => Array.from({ length: n2 }, (_, i) => addDays(today, i - n2 + 1));
var branch = (over2) => ({
  kind: "",
  type: "Showroom",
  color: "black",
  portal: "Google Sheet",
  crmBrand: null,
  outletIds: [],
  handsTo: [],
  adAccounts: [],
  brands: [],
  erpBranch: "",
  sheetUrl: "",
  isNew: false,
  addedOn: null,
  ...over2
});
var BRANCHES = [
  branch({ id: "CKJ", name: "Carress Hill Park", erpBranch: "Hill Park", outletIds: ["o1"], adAccounts: ["11"], brands: ["Carress", "The Sofa Barn"] }),
  branch({ id: "PJ", name: "2990s Riverside", erpBranch: "Riverside", outletIds: ["o2"], adAccounts: ["12"], brands: ["2990's"] }),
  branch({ id: "DC", name: "Dream Crafter (DC)", type: "Revenue Team", portal: "DC CRM", crmBrand: "dc", adAccounts: ["13"], erpBranch: "HQ" }),
  branch({ id: "IR", name: "Revenue Team (IR)", type: "Revenue Team", portal: "IR CRM", crmBrand: "conts", adAccounts: ["14"], erpBranch: "HQ" }),
  branch({ id: "LV", name: "Lead View", type: "Lead generation", portal: "Lead View", handsTo: ["CKJ", "PJ"] })
];
function sampleReport(days = 92) {
  const d = dice(7);
  const crm = [];
  const lv = [];
  const visits = [];
  const spend = [];
  const sheetInq = [];
  daysTo(days).forEach((day5, at9) => {
    const morning = `${day5}T02:00:00Z`;
    for (const b of BRANCHES) for (const a of b.adAccounts) spend.push({ a, day: day5, amt: d.int(40, 260) + d.int(0, 99) / 100 });
    if (d.next() < 0.4) spend.push({ a: "sheet:CKJ", day: day5, amt: d.int(10, 60) });
    sheetInq.push({ b: "CKJ", day: day5, n: d.int(2, 14) });
    if (at9 >= days - 31) sheetInq.push({ b: "PJ", day: day5, n: d.int(1, 9) });
    for (const [outletId, room2] of [["o1", "CKJ"], ["o2", "PJ"]]) {
      for (let i = d.int(0, 5); i > 0; i--) {
        lv.push({
          id: `l-${room2}-${at9}-${i}`,
          channel: d.of(["messenger", "instagram", "whatsapp"]),
          brandId: null,
          ad: d.next() < 0.5 ? "ad1" : "",
          name: "Somebody",
          phone: null,
          phoneState: null,
          createdAt: morning,
          outletId,
          agent: "",
          repAt: null,
          repBy: "",
          crAt: null,
          appt: null,
          apptAt: null,
          shown: null,
          cameAt: d.next() < 0.1 ? `${day5}T06:00:00Z` : null,
          closedAt: null,
          sale: null,
          lostAt: null
        });
      }
      for (let i = d.int(0, 3); i > 0; i--) {
        const sold = d.next() < 0.4;
        visits.push({
          id: `v-${room2}-${at9}-${i}`,
          outletId,
          visitOn: day5,
          name: "Somebody",
          phone: null,
          salesPerson: d.of(["ANA LIM", "Ben", "ben", "Cara", null]),
          brand: room2 === "CKJ" ? d.of(["Carress", "The Sofa Barn"]) : "2990's",
          source: d.of(["facebook", "xhs", "organic"]),
          products: d.of(["[Mattress] A1201F", "[Mattress] A1201S, Bedframe", "[Mattress] FORTE", "[Sofa] ZZ 12"]),
          status: sold ? "close_sales" : "follow_up",
          purchaseOn: sold ? d.next() < 0.2 && at9 < days - 4 ? addDays(day5, 3) : day5 : null,
          orderNo: null,
          sales: sold ? d.next() < 0.1 ? null : d.int(8, 60) * 100 : null,
          contactId: null,
          updatedAt: null
        });
      }
    }
    for (const brand of ["dc", "conts"]) {
      for (let i = d.int(0, 4); i > 0; i--) {
        const won = d.next() < 0.12;
        const visit = won || d.next() < 0.2 ? addDays(day5, d.int(1, 9)) : "";
        const kept = visit && visit <= TODAY;
        crm.push({
          id: `c-${brand}-${at9}-${i}`,
          brand,
          channel: d.of(["whatsapp", "messenger"]),
          ad: d.next() < 0.7 ? "ad9" : "",
          form: "",
          name: "Somebody",
          phone: null,
          status: won ? "won" : "new",
          amount: won ? d.int(50, 400) * 100 : null,
          agent: "Dan",
          createdAt: morning,
          repAt: null,
          repBy: "",
          crAt: null,
          wonAt: won ? `${addDays(day5, d.int(0, 12))}T03:00:00Z` : null,
          apAt: kept ? `${visit}T04:00:00Z` : null,
          apState: kept ? "attended" : null
        });
      }
    }
  });
  return {
    scope: { all: false, marketing: true, branches: BRANCHES.map((b) => b.id) },
    branches: BRANCHES,
    outlets: [{ id: "o1", name: "Carress Hill Park" }, { id: "o2", name: "2990s Riverside" }],
    accounts: [{ id: "11", name: "Carress I" }, { id: "12", name: "2990s I" }, { id: "13", name: "DC I" }, { id: "14", name: "IR I" }],
    spend,
    crm,
    lv,
    visits,
    sheetInq,
    pending: [],
    earliest: daysTo(days)[0]
  };
}
var sofa = (m, mod, q, a, more = {}) => ({ g: "sofa", c: `${m}-${mod}`, q, a, k: "SOFA", m, mod, f: "AA-01", fl: "AA-01 Sand", sh: "28", ...more });
var bed = (kind, m, sz, q, a) => ({ g: kind.toLowerCase(), c: `${m} (${sz})`, q, a, k: kind, m, sz });
var LINES2 = [
  (d) => [sofa("KITTU", "2A(LHF)", 1, d.int(20, 40) * 100), sofa("KITTU", "L(RHF)", 1, 0)],
  (d) => [sofa("KITTU", "2A(RHF)", 1, d.int(20, 40) * 100, { f: "AA-02", fl: "AA-02 Stone", sh: "24", up: ["Latex Seat"] }), sofa("KITTU", "1NA", 2, 0), sofa("KITTU", "L(LHF)", 1, 0)],
  (d) => [sofa("Bolla", "2S", d.int(1, 2), d.int(15, 25) * 100), { g: "accessory", c: "P", n: "PILLOW", q: 1, a: 0, k: "ACCESSORY" }],
  (d) => [bed("MATTRESS", "Nimbo", "6FT", 1, d.int(12, 30) * 100), bed("BEDFRAME", "Pillar", "6FT", 1, d.int(8, 15) * 100)],
  (d) => [bed("MATTRESS", "Nimbo", d.of(["5FT", "3FT"]), d.int(1, 3), d.int(12, 30) * 100)],
  () => [{ g: "dining", c: "TOP", n: "DINING TABLE TOP", q: 1, a: 3e3, k: "DINING" }, { g: "dining", c: "CHAIR", n: "DINING CHAIR", q: 6, a: 0, k: "DINING" }],
  (d) => [{ g: "accessory", c: "P", n: "PILLOW", q: d.int(1, 4), a: 120, k: "ACCESSORY" }]
];
function sampleOrders(days = 120, today = TODAY) {
  const d = dice(11);
  const orders = daysTo(days, today).flatMap((day5, at9) => Array.from({ length: d.int(0, 4) }, (_, i) => {
    const lines2 = [...d.of(LINES2)(d), ...d.next() < 0.25 ? d.of(LINES2)(d) : [], ...d.next() < 0.5 ? [{ g: "service", c: "SVC-DELIVERY", n: "Delivery fee", q: 1, a: 250, k: "SERVICE" }] : []];
    return {
      id: `S-${at9}-${i}`,
      day: day5,
      venue: d.of(["2990s Riverside", "2990s Riverside", "2990s Riverside", "Harbour Hall", "HARBOUR HALL", "Lake Centre"]),
      state: d.of(["Selangor", "Selangor", "Kuala Lumpur", "Johor", null]),
      by: null,
      total: lines2.reduce((t, l) => t + l.a, 0),
      lines: lines2
    };
  }));
  return { orders, missing: 0, lastAt: null };
}
var ad = (id2, set, camp, over2 = {}) => ({
  id: id2,
  name: `Ad ${id2}`,
  set,
  camp,
  outlet: "kj",
  account: "a1",
  as: "lead",
  goal: "chat",
  kind: "photo",
  slides: 0,
  photo: null,
  on: true,
  since: "2026-11-01",
  url: null,
  days: [],
  ...over2
});
var day4 = (at9, rm2, got = 0, shown = 1e3, clicks = 10) => [at9, rm2, got, shown, clicks, 0];
var group = (name, budget, on, over2 = false) => ({ name, budget, on, over: over2 });
var SAMPLE_ADS = {
  from: "2026-11-01",
  to: "2026-12-10",
  sst: 0.08,
  refused: [],
  unlisted: [],
  readAt: Date.parse("2026-12-10T11:10:00Z"),
  outlets: { kj: { name: "Kelana Jaya", brand: { code: "CAR", name: "Carres" } }, pj: { name: "Petaling Jaya", brand: { code: "2990", name: "2990 Home" } } },
  accounts: { a1: "Carres KJ", a2: "Home PJ" },
  camps: { c1: group("Sofa", null, true), c2: group("Beds", 80, true), c3: group("Sofa PNG", 40, true), c4: group("[BA] Likes", null, true), c5: group("Old", 10, false) },
  sets: { s1: group("Broad", 30, true), s2: group("Interest", 20, false), s3: group("Beds broad", null, true), s4: group("Beds two", null, true), s5: group("PNG", null, true), s6: group("Likes", 15, true), s7: group("Old", null, false) },
  ads: [
    ad("1", "s1", "c1", { name: "[\u4EA7\u54C1USP] Corner sofa", kind: "video", days: [day4(0, 10, 1), day4(30, 20, 2), day4(31, 20, 2, 3e3, 90)] }),
    ad("2", "s2", "c1", { name: "[Promotion] Two for one", on: false, days: [day4(30, 60, 3)] }),
    ad("3", "s3", "c2", { goal: "lead", kind: "deck", since: "2026-12-05", days: [day4(34, 30, 6)] }),
    ad("4", "s4", "c2", { outlet: "kj", days: [day4(34, 5)] }),
    ad("5", "s5", "c3", { outlet: "pj", account: "a2", as: "out", days: [day4(32, 500, 5)] }),
    ad("6", "s6", "c4", { outlet: "pj", account: "a2", as: "brand", days: [day4(33, 40, 1)] }),
    ad("7", "s7", "c5", { on: false, days: [day4(2, 9, 1)] })
  ]
};

// src/test/mkt-sample-billing.ts
import { readFileSync as readFileSync12 } from "node:fs";
import { join as join12 } from "node:path";

// src/lib/marketing/bill-book.ts
var at7 = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
var plus = (m, n2) => {
  const i = at7(m) + n2;
  return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}`;
};
var sen = (n2) => Math.round((n2 ?? 0) * 100);
function duesOf(l, from, to) {
  const end = l.last && l.last < to ? l.last : to;
  const out = [];
  if (l.kind === "recurring") {
    for (let m = l.first > from ? l.first : from; m <= end; m = plus(m, 1)) {
      out.push({ month: m, part: 1, amount: l.prices.filter((p) => p.month <= m).at(-1)?.amount ?? null });
    }
    return out;
  }
  const all3 = l.prices[0]?.amount ?? null;
  const part = Math.round(sen(all3) / l.over);
  for (let n2 = 1; n2 <= l.over; n2++) {
    const month = plus(l.first, n2 - 1);
    if (month >= from && month <= end) out.push({ month, part: n2, amount: all3 === null ? null : (n2 < l.over ? part : sen(all3) - part * (l.over - 1)) / 100 });
  }
  return out;
}

// src/test/mkt-sample-billing.ts
var read2 = (name) => JSON.parse(readFileSync12(join12(process.cwd(), `docs/design_handoff_marketing_view_v2/sample-data/${name}.json`), "utf8"));
var SOLD = read2("billing");
var PACKS = read2("packages").rows;
var FLOWS2 = read2("workflows").rows;
var uuid2 = (kind, n2) => `00000000-0000-4000-8${String(kind).padStart(3, "0")}-${String(n2).padStart(12, "0")}`;
var sampleCo = (code) => uuid2(1, SOLD.companies.findIndex((c) => c[0] === code) + 1);
var sampleGood = (name) => uuid2(2, PACKS.findIndex((p) => p.name === name) + 1);
var sampleLine = (n2) => uuid2(3, n2);
var SAMPLE_BILL_DAY = "2026-12-24";
var NOW2 = "2026-12";
var FROM = "2026-07";
var TO = "2027-12";
var first = (m) => `${m}-01`;
var itemsOf = (p) => p.lines.map(([id2, n2]) => {
  const i = FLOWS2.findIndex((f) => f.id === id2);
  return { name: FLOWS2[i].name, icon: FLOWS2[i].icon, n: n2, flow: uuid2(4, i + 1), saved: true };
});
function sampleBookRow() {
  return {
    read: 1,
    today: SAMPLE_BILL_DAY,
    now: first(NOW2),
    from: first(FROM),
    to: first(TO),
    closed: [],
    cos: SOLD.companies.map(([code, name]) => ({ id: sampleCo(code), code, name, group: true })),
    goods: PACKS.map((p) => ({ id: sampleGood(p.name), name: p.name, kind: p.per ? "recurring" : "one", price: p.price, items: itemsOf(p) })),
    lines: SOLD.first.map((l, i) => {
      const pack = PACKS.find((p) => p.id === l.p);
      const rule = { kind: l.every ? "recurring" : "one", first: l.from, last: l.to || null, over: l.over, prices: l.price.map(([month, amount]) => ({ month, amount })) };
      return {
        id: sampleLine(i + 1),
        project: null,
        co: sampleCo(l.co),
        product: sampleGood(pack.name),
        name: l.name,
        note: l.note,
        kind: rule.kind,
        first: first(l.from),
        last: rule.last && first(rule.last),
        over: l.over,
        rev: 1,
        items: itemsOf(pack),
        prices: rule.prices.map((p) => ({ month: first(p.month), amount: p.amount, given: first(p.month) })),
        tasks: [],
        months: duesOf(rule, FROM, TO).map((d) => {
          const done = l.done[d.month];
          return {
            month: first(d.month),
            part: d.part,
            amount: d.amount,
            is: done ? done[2] ? "paid" : done[0] ? "sent" : "sub" : d.month > NOW2 ? "soon" : "open",
            bill: done ? { id: uuid2(5, (i + 1) * 100 + Number(d.month.slice(5))), on: done[1], by: "Rachel", no: done[0] || null, billed: done[0] ? done[1] : null, paid: done[2] || null } : null
          };
        })
      };
    })
  };
}
var samplePackRow = () => ({
  products: PACKS.map((p, i) => ({
    id: sampleGood(p.name),
    code: `PRD-26${String(i + 1).padStart(3, "0")}`,
    name: p.name,
    kind: p.per ? "recurring" : "one",
    price: p.price,
    cost: null,
    status: "active",
    rev: 1,
    version: 1,
    changed: false,
    account: null,
    groups: [{ name: "", items: p.lines.map(([id2, n2]) => ({ name: "", qty: n2, workflow: sampleFlowId(FLOWS2.find((f) => f.id === id2).name) })) }]
  }))
});

// src/test/mkt-sample-minutes.ts
import { readFileSync as readFileSync13 } from "node:fs";
import { join as join13 } from "node:path";
var read3 = (file2) => JSON.parse(readFileSync13(join13(process.cwd(), "docs/design_handoff_marketing_view_v2/sample-data", file2), "utf8")).rows;
var SAMPLE_NOTES = read3("minutes.json");
var SAMPLE_FORMS = read3("minutes-templates.json");
var TYPES = {
  text: { type: "Long text" },
  points: { type: "Table", ask: "points" },
  decide: { type: "Table", ask: "decide" },
  action: { type: "Table", ask: "action" },
  table: { type: "Table" },
  date: { type: "Date" },
  place: { type: "Short text", ask: "place" },
  photo: { type: "File", ask: "photo" },
  file: { type: "File", ask: "file" },
  sign: { type: "Signature" }
};
var COLS = { points: [["Topic", "text"], ["Notes", "text"]], decide: [["Decision", "text"]], action: [["What", "text"], ["Who", "who"], ["Due", "date"]] };
var CELL = { text: "Text", num: "Number", who: "Person", date: "Date" };
var colsOf = (p) => p.cols ?? COLS[p.t];
var rowsOf2 = (p, v) => v.map((l) => (Array.isArray(l) ? l : [l]).map((c, i) => colsOf(p)?.[i]?.[1] === "who" && c ? sampleStaff(c) ?? c : c));
var TOP_FIELDS = (name) => [
  { id: "title", name, type: "Title", req: false, pic: true, lock: false },
  { id: "project", name: "Project (from Projects)", type: "Project link", req: false, pic: true, lock: true },
  { id: "people", name: "Attendees", type: "People", req: false, pic: true, lock: true }
];
var fieldOf = (p) => ({
  id: p.k,
  name: p.name,
  req: p.req,
  pic: p.pic,
  lock: false,
  ...TYPES[p.t],
  ...TYPES[p.t].type === "Table" ? { cols: colsOf(p)?.map(([name, t]) => ({ name, type: CELL[t] })), staffRows: true, staffCols: false, ...p.pre ? { rows: rowsOf2(p, p.pre) } : {} } : {},
  ...typeof p.pre === "string" ? { pre: p.pre } : {}
});
var rulesOf = (ok) => ({ sign: false, pic: ok === "PIC", picAll: false, project: false, file: false, lock: false });
var FILES = {
  "2 photos": ["Bedroom, evening light.jpg", "Headboard close-up.jpg"].map((name, i) => ({ path: `minutes/00000000-0000-4000-8000-00000000000${i}/${name}`, name, size: 24e4, mime: "image/jpeg" })),
  "Hall 2 floor plan.pdf": [{ path: "minutes/00000000-0000-4000-8000-000000000009/Hall 2 floor plan.pdf", name: "Hall 2 floor plan.pdf", size: 82e4, mime: "application/pdf" }]
};
var valOf = (p) => TYPES[p.t].type === "File" ? FILES[String(p.v)] : TYPES[p.t].type === "Table" ? { rows: rowsOf2(p, p.v), ids: p.v.map((_, i) => `${p.k}${i}`) } : p.v;
var at8 = (t) => `${t.replace(" ", "T")}:00+08:00`;
function sampleNote(code, over2 = {}) {
  const n2 = SAMPLE_NOTES.find((x) => x.id === code);
  const tasks = sampleBoard().projects;
  const waits = n2.done && n2.ok === "PIC" && !n2.signed?.pic;
  return {
    id: n2.id,
    code: n2.id,
    intake: false,
    project: null,
    title: n2.name,
    on: n2.on,
    writer: sampleStaff(n2.who),
    people: n2.people.map(sampleStaff),
    status: !n2.done ? "draft" : waits ? "sent" : "completed",
    rev: 4,
    vals: Object.fromEntries(n2.parts.filter((p) => p.v !== void 0).map((p) => [p.name, valOf(p)])),
    signed: { ...n2.signed?.by ? { by: { name: n2.who, staff: sampleStaff(n2.who), at: at8(n2.signed.by) } } : {}, ...n2.signed?.pic ? { pic: { name: "Kelvin Tan", at: at8(n2.signed.pic) } } : {} },
    today: SAMPLE_TODAY,
    madeAt: `${n2.on}T09:00:00+08:00`,
    updatedAt: `${n2.on}T17:00:00+08:00`,
    updatedBy: n2.who,
    mine: true,
    template: { id: `form-${n2.icon}`, version: 1, name: SAMPLE_FORMS.find((f) => f.icon === n2.icon)?.name ?? "", icon: n2.icon, fields: [...TOP_FIELDS(n2.name), ...n2.parts.map(fieldOf)], rules: rulesOf(n2.ok) },
    pic: { name: n2.ok ? "Kelvin Tan" : null, wa: n2.ok ? "012-345 6789" : null, sentAt: n2.ok && n2.signed?.by ? at8(n2.signed.by) : null, reply: null, linkCode: waits ? "a".repeat(32) : null },
    picFor: null,
    links: n2.tasks.map((id2) => {
      const p = tasks.find((t) => t.id === id2);
      return { id: id2, trackId: id2, title: p?.title ?? id2, sub: p?.sub ?? "", item: null };
    }),
    campaigns: [],
    names: Object.fromEntries(["Aina", "Ali", "Hafiz", "Jason", "Mei", "Rachel", "Siti", "Wei Lun"].map((x) => [sampleStaff(x), x])),
    ...over2
  };
}
var sampleForms = () => ({
  folders: [],
  templates: SAMPLE_FORMS.map((f, i) => {
    const fields = [...TOP_FIELDS(f.name), ...f.parts.map(fieldOf)];
    const [icon, people, rules] = [f.icon, f.people.map(sampleStaff), rulesOf(f.ok)];
    return { id: `form-${f.id}`, name: f.name, icon, people, fields, rules, rev: 1, version: 1, changed: false, folder: null, sort: i, inUse: false, usedBy: [], open: 0, openOnLive: 0, published: { name: f.name, icon, people, fields, rules } };
  })
});
var samplePicks = () => sampleForms().templates.map(({ id: id2, name, icon, people, version, fields, rules }) => ({ id: id2, name, icon, people, version, fields, rules }));

// src/lib/permissions.ts
var PERMISSIONS = [
  "dashboard",
  "approvals",
  // Opens the approval queue and nothing else (2026-10-09) — what one may decide
  // there is their Approve's (lib/approval-domains.ts).
  "approvals_queue",
  "treasury",
  "payroll_payouts",
  "billing",
  "categories",
  "hr_costing",
  "revenue",
  "product_list",
  "director_salary",
  "director_pool",
  "team",
  // People without the staff table (2026-10-10, PR4b): Team · View at any reach
  // with no Salary tick — the roster through team_directory(), the chart
  // through team_org_chart(). Opens reading only (lib/team-directory.ts).
  "team_directory",
  "team_invite",
  "salary_individual",
  "dept_pool",
  "venture_pool",
  "opex",
  "claims",
  "claims_approve",
  "reports",
  "dept_reports",
  "reconciliation",
  "audit_log",
  "settings",
  "department_mode",
  "override",
  "permissions_manage",
  "member_portal",
  "member_quote",
  "member_requests",
  "member_memos",
  "member_requests_manage",
  "member_memos_manage",
  // The CRM (2026-10-10): CRM · View opens the first, CRM · Manage the second.
  "member_crm",
  "crm_manage",
  // HR revamp round 2 (2026-10-11, mig 20261011060000): each module's View
  // opens its key — Meeting rooms · Edit the second rooms key.
  "documentation",
  "hiring",
  "meeting_rooms",
  "meeting_rooms_manage",
  "guest_link",
  // HR › Attendance (2026-10-15, mig 20261015030000): Attendance · View opens it.
  "attendance",
  // Lead View (2026-10-16, mig 20261016300000): Lead View · View opens it.
  "leads",
  // IT support's desk (2026-10-20, mig 20261021020000): IT requests · View opens it — a Revenue app account may hold it.
  "it_requests",
  // The Revenue app's Free test & Library (2026-11-16, mig 20261117010000): Free test & Library · View opens it — a Revenue app account may hold it.
  "rev_training",
  // A bill's commission ratio in the Revenue app (2026-11-27, mig 20261127140500): Commission ratio · View opens it — a Revenue app account may hold it.
  "comm_ratio",
  // Marketing's own view (2026-10-23, mig 20261023214000): Marketing · View opens it.
  "marketing",
  // Marketing's own pool in that view (2026-10-28, mig 20261028120000): Marketing pool · View opens it.
  "marketing_pool"
];

// src/lib/permission-actions.ts
var KEY_ACTIONS = {
  dashboard: ["dashboard.view"],
  // The queue's Approve — the Principal's — also carries HR Costing's, Director
  // Salary's and Revenue's: deciding a payroll run or an Invoice Pool release
  // was only ever theirs (20261009010000 moved the three rows here).
  approvals: ["approvals.view", "approvals.approve", "hr_costing.approve", "director_salary.approve", "revenue.approve"],
  approvals_queue: ["approvals.view"],
  treasury: ["treasury.view", "treasury.create", "treasury.edit", "treasury.void", "treasury.export"],
  override: ["treasury.approve"],
  billing: ["billing.view", "billing.create", "billing.edit", "billing.void", "billing.export"],
  categories: ["categories.view", "categories.manage"],
  hr_costing: ["hr_costing.view", "hr_costing.create", "hr_costing.edit", "hr_costing.export"],
  revenue: ["revenue.view", "revenue.create", "revenue.edit", "revenue.export", "revenue.manage"],
  product_list: ["product_list.view", "product_list.edit"],
  director_salary: ["director_salary.view", "director_salary.edit"],
  director_pool: ["director_pool.view", "director_pool.edit"],
  team: ["team.view", "team.create", "team.edit", "team.manage"],
  team_invite: ["accounts.view", "accounts.create"],
  permissions_manage: ["accounts.view", "accounts.manage"],
  dept_pool: ["dept_pool.view", "dept_pool.export"],
  venture_pool: ["venture_pool.view", "venture_pool.create", "venture_pool.edit", "venture_pool.export"],
  opex: ["opex.view", "opex.export"],
  claims: ["claims.view", "claims.create", "claims.edit", "claims.void"],
  claims_approve: ["claims.approve"],
  reports: ["reports.view", "reports.export"],
  dept_reports: ["dept_reports.view", "dept_reports.export"],
  reconciliation: ["reconciliation.view", "reconciliation.create", "reconciliation.edit", "reconciliation.approve"],
  audit_log: ["audit_log.view", "audit_log.export"],
  settings: ["settings.view", "settings.manage"],
  department_mode: ["settings.manage"],
  member_requests_manage: ["member.view", "member.manage"],
  member_memos_manage: ["member.view", "member.manage"],
  member_portal: ["revenue_app.view"],
  member_insight: ["revenue_app.view"],
  member_memos: ["revenue_app.view"],
  member_quote: ["revenue_app.create"],
  member_requests: ["revenue_app.create"],
  // The CRM (20261010020000): their own line, or the Control panel.
  member_crm: ["crm.view", "crm.edit"],
  crm_manage: ["crm.view", "crm.edit", "crm.manage"],
  view_switch: ["view_switch.view"],
  // HR revamp round 2 (20261011060000): Documentation, Hiring, Meeting rooms
  // (booking, and the rooms themselves), the Guest link.
  documentation: ["documentation.view", "documentation.create", "documentation.edit"],
  hiring: ["hiring.view", "hiring.create", "hiring.edit", "hiring.approve"],
  meeting_rooms: ["rooms.view", "rooms.create"],
  meeting_rooms_manage: ["rooms.view", "rooms.create", "rooms.edit"],
  guest_link: ["guest_link.view", "guest_link.edit"],
  // HR › Attendance (20261015030000).
  attendance: ["attendance.view", "attendance.create", "attendance.edit", "attendance.approve"],
  // Lead View (20261016300000).
  leads: ["leads.view", "leads.create", "leads.edit", "leads.manage"],
  // IT support's desk (20261021020000): read everybody's requests; write notes and set their status.
  it_requests: ["it_requests.view", "it_requests.edit"],
  // The Revenue app's Free test and Library (20261117010000): read everything and everybody's scores; write; change.
  rev_training: ["rev_training.view", "rev_training.create", "rev_training.edit"],
  // A bill's commission ratio (20261127140500): the bill's ⋯ › Adjust commission in the Revenue app — read it; set it.
  comm_ratio: ["comm_ratio.view", "comm_ratio.edit"],
  // Marketing's own view (20261023214000): its pages, starting projects, working stages, approving, the manager tools.
  marketing: ["marketing.view", "marketing.create", "marketing.edit", "marketing.approve", "marketing.manage"],
  // Marketing's own pool (20261028120000): Finance's Marketing P&L and Cash Flow, and their Excel and PDF.
  marketing_pool: ["marketing_pool.view", "marketing_pool.export"]
};
var VIEW_KEYS = /* @__PURE__ */ new Map();
for (const [key, list3] of Object.entries(KEY_ACTIONS)) {
  for (const fa of list3) {
    if (!fa.endsWith(".view")) continue;
    const fn = fa.slice(0, -".view".length);
    VIEW_KEYS.set(fn, [...VIEW_KEYS.get(fn) ?? [], key]);
  }
}
export {
  KEY_ACTIONS,
  PERMISSIONS,
  READS_WHILE_VIEWING_AS,
  SAMPLE_FLOWS,
  SAMPLE_NOTES,
  SAMPLE_NOW,
  SAMPLE_TODAY,
  claimId,
  claimRow,
  productKey,
  rowsOf,
  sampleApproval,
  sampleBoard,
  sampleBookRow,
  sampleBuddy,
  sampleCalBoard,
  sampleCalendar,
  sampleCampKit,
  sampleCampaign,
  sampleCampaigns,
  sampleChats,
  sampleClaimPage,
  sampleClaims,
  sampleContext,
  sampleFlowDoc,
  sampleFlowId,
  sampleForms,
  sampleHomes,
  sampleId,
  sampleLibList,
  sampleLibTree,
  sampleMine,
  sampleMinutes,
  sampleNewTask,
  sampleNote,
  sampleOrders,
  samplePackRow,
  samplePicks,
  sampleProduct,
  sampleReport,
  sampleShop,
  sampleSpaceBoard,
  sampleSpaceWork,
  sampleStaff,
  sampleTalk2 as sampleTalk,
  sampleTalkCounts,
  sampleTask,
  sampleTrackRow,
  sampleWorkflows,
  taskFromRow
};
